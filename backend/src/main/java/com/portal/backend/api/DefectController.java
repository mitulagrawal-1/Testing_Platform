package com.portal.backend.api;

import com.portal.backend.auth.AppUser;
import com.portal.backend.auth.AuthInterceptor;
import com.portal.backend.auth.Role;
import com.portal.backend.domain.*;
import com.portal.backend.domain.Enums.*;
import com.portal.backend.domain.Repos.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Defects: a tester logs one from a failed case, a developer works on it and marks it fixed, which puts the case
 * into a retest sub-run for the tester. Passing the retest closes the defect; failing it reopens it.
 */
@RestController
@RequestMapping("/api")
@Transactional
public class DefectController {

    private final Access access;
    private final ProjectRepo projects;
    private final ProjectMemberRepo members;
    private final TestCaseRepo cases;
    private final TestCaseVersionRepo versions;
    private final TestRunRepo runs;
    private final TestRunMemberRepo team;
    private final TestRunItemRepo items;
    private final TestRunItemHistoryRepo history;
    private final DefectRepo defects;
    private final DefectEventRepo events;
    private final Notifier notifier;

    public DefectController(Access access, ProjectRepo projects, ProjectMemberRepo members, TestCaseRepo cases,
                            TestCaseVersionRepo versions, TestRunRepo runs, TestRunMemberRepo team, TestRunItemRepo items,
                            TestRunItemHistoryRepo history, DefectRepo defects, DefectEventRepo events, Notifier notifier) {
        this.history = history;
        this.access = access;
        this.projects = projects;
        this.members = members;
        this.cases = cases;
        this.versions = versions;
        this.runs = runs;
        this.team = team;
        this.items = items;
        this.defects = defects;
        this.events = events;
        this.notifier = notifier;
    }

    public record LogDefect(@NotBlank @Size(max = 300) String title, @Size(max = 20000) String description,
                            Priority severity, Long assigneeId) {}

    public record EditDefect(@Size(max = 300) String title, @Size(max = 20000) String description, Priority severity) {}

    public record AssignBody(Long userId) {}

    public record NoteBody(@Size(max = 10000) String note) {}

    public static String key(Project p, Defect d) {
        return p.getKey() + "-D" + d.getNumber();
    }

    // ---------------------------------------------------------------- reading

    @GetMapping("/projects/{pid}/defects")
    @Transactional(readOnly = true)
    public List<Dto.DefectSummary> list(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long pid) {
        access.project(me, pid);
        return summaries(defects.findByProjectIdOrderByCreatedAtDesc(pid));
    }

    /** Defects assigned to me or reported by me, in projects I can still see. */
    @GetMapping("/me/defects")
    @Transactional(readOnly = true)
    public List<Dto.DefectSummary> mine(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me) {
        Set<Long> visible = access.visibleProjects(me).stream().map(Project::getId).collect(Collectors.toSet());
        // Developers also see unassigned open defects on their projects, so a "notify all developers" defect has an owner-to-be.
        Set<Long> devProjects = members.findByUserId(me.getId()).stream().filter(m -> m.getRole() == Role.DEVELOPER)
                .map(ProjectMember::getProjectId).filter(visible::contains).collect(Collectors.toSet());
        Map<Long, Defect> out = new LinkedHashMap<>();
        defects.mine(me.getId()).stream().filter(d -> visible.contains(d.getProjectId())).forEach(d -> out.put(d.getId(), d));
        if (!devProjects.isEmpty()) {
            defects.findByProjectIdInAndAssigneeIdIsNullAndStatusNot(devProjects, DefectStatus.CLOSED).forEach(d -> out.putIfAbsent(d.getId(), d));
        }
        return summaries(out.values().stream().sorted(Comparator.comparing(Defect::getUpdatedAt).reversed()).toList());
    }

    /** Developers on a project, for the "assign to" picker. */
    @GetMapping("/projects/{pid}/developers")
    @Transactional(readOnly = true)
    public List<Dto.UserRef> developers(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long pid) {
        access.project(me, pid);
        return developerIds(pid).stream().map(access::userRef).filter(Objects::nonNull)
                .sorted(Comparator.comparing(Dto.UserRef::name, String.CASE_INSENSITIVE_ORDER)).toList();
    }

    @GetMapping("/defects/{id}")
    @Transactional(readOnly = true)
    public Map<String, Object> get(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id) {
        return detail(me, load(me, id));
    }

    // ---------------------------------------------------------------- logging a defect

    @PostMapping("/run-items/{itemId}/defects")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> log(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long itemId,
                                   @Valid @RequestBody LogDefect body) {
        TestRunItem i = items.findById(itemId).orElseThrow(() -> Access.notFound("Run item"));
        TestRun r = access.run(me, i.getRunId());
        Project p = access.writableProject(me, r.getProjectId());
        if (i.getResult() != Result.FAILED) throw Access.bad("Mark the case as Failed before logging a defect");
        if (hasActiveDefect(i.getId())) throw Access.conflict("This case already has an open defect. Failing its retest reopens that defect");
        if (body.assigneeId() != null) requireDeveloper(p.getId(), body.assigneeId());

        Defect d = new Defect(p.getId(), access.lockCounters(p).nextDefectNumber(), i.getTestCaseId(), r.getId(), i.getId(), me.getId());
        d.setTitle(body.title().trim());
        d.setDescription(Access.clean(body.description()));
        d.setSeverity(body.severity() == null ? Priority.MEDIUM : body.severity());
        d.setAssigneeId(body.assigneeId());
        d = defects.save(d);
        events.save(new DefectEvent(d.getId(), me.getId(), "CREATED", null));

        String k = key(p, d);
        if (d.getAssigneeId() != null) {
            notifier.send(d.getAssigneeId(), me.getId(), "DEFECT_ASSIGNED", k + " assigned to you: " + d.getTitle(),
                    me.getName() + " logged it from " + r.getName(), link(d));
        } else {
            notifier.send(developerIds(p.getId()), me.getId(), "DEFECT_NEW", "New defect " + k + ": " + d.getTitle(),
                    "Not assigned yet. " + me.getName() + " logged it from " + r.getName(), link(d));
        }
        return detail(me, d);
    }

    // ---------------------------------------------------------------- changes

    @PutMapping("/defects/{id}")
    public Map<String, Object> edit(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                                    @Valid @RequestBody EditDefect body) {
        Defect d = writable(me, id);
        if (!isReporter(me, d) && !access.isManager(me, d.getProjectId())) throw Access.forbidden("Only the reporter or a Test Manager can edit a defect");
        if (body.title() != null) d.setTitle(Access.required(body.title(), "Title"));
        if (body.description() != null) d.setDescription(Access.clean(body.description()));
        if (body.severity() != null) d.setSeverity(body.severity());
        d.touch();
        return detail(me, d);
    }

    @PutMapping("/defects/{id}/assignee")
    public Map<String, Object> assign(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                                      @RequestBody AssignBody body) {
        Defect d = writable(me, id);
        if (!isReporter(me, d) && !access.isManager(me, d.getProjectId())) throw Access.forbidden("Only the reporter or a Test Manager can reassign a defect");
        if (d.getStatus() == DefectStatus.CLOSED) throw Access.conflict("This defect is closed");
        if (body.userId() != null) requireDeveloper(d.getProjectId(), body.userId());
        if (Objects.equals(d.getAssigneeId(), body.userId())) return detail(me, d);
        d.setAssigneeId(body.userId());
        Dto.UserRef who = access.userRef(body.userId());
        events.save(new DefectEvent(d.getId(), me.getId(), "ASSIGNED", who == null ? "Unassigned" : who.name()));
        String k = keyOf(d);
        notifier.send(body.userId(), me.getId(), "DEFECT_ASSIGNED", k + " assigned to you: " + d.getTitle(),
                me.getName() + " assigned it to you", link(d));
        return detail(me, d);
    }

    /** A developer picks the defect up (unassigned defects are assigned to them). */
    @PostMapping("/defects/{id}/start")
    public Map<String, Object> start(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id) {
        Defect d = writable(me, id);
        if (!canWorkOn(me, d)) throw Access.forbidden("Only the assigned developer can start this defect");
        if (d.getStatus() != DefectStatus.OPEN && d.getStatus() != DefectStatus.REOPENED) throw Access.conflict("Only open or reopened defects can be started");
        if (d.getAssigneeId() == null) d.setAssigneeId(me.getId());
        d.setStatus(DefectStatus.IN_PROGRESS);
        events.save(new DefectEvent(d.getId(), me.getId(), "STARTED", null));
        notifier.send(d.getReportedBy(), me.getId(), "DEFECT_STARTED", me.getName() + " started on " + keyOf(d),
                d.getTitle(), link(d));
        return detail(me, d);
    }

    /** The developer is done: the case goes into a retest sub-run for the person who reported it. */
    @PostMapping("/defects/{id}/fix")
    public Map<String, Object> fix(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                                   @Valid @RequestBody NoteBody body) {
        Defect d = writable(me, id);
        if (!canWorkOn(me, d) && !access.isManager(me, d.getProjectId())) throw Access.forbidden("Only the assigned developer can mark this defect fixed");
        if (d.getStatus() == DefectStatus.FIXED || d.getStatus() == DefectStatus.CLOSED) throw Access.conflict("This defect is already " + (d.getStatus() == DefectStatus.FIXED ? "waiting for retest" : "closed"));
        String note = Access.required(body == null ? null : body.note(), "A note on what was fixed");
        if (d.getAssigneeId() == null && access.isDeveloper(me, d.getProjectId())) d.setAssigneeId(me.getId());

        TestRunItem retest = queueRetest(d);
        TestRun rr = runs.findById(retest.getRunId()).orElseThrow();
        d.markFixed(note, rr.getId(), retest.getId());
        events.save(new DefectEvent(d.getId(), me.getId(), "FIXED", note));
        notifier.send(d.getReportedBy(), me.getId(), "DEFECT_FIXED", keyOf(d) + " is fixed and ready for retest",
                me.getName() + ": " + note, "/runs/" + rr.getId() + "?item=" + retest.getId());
        return detail(me, d);
    }

    @PostMapping("/defects/{id}/close")
    public Map<String, Object> close(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                                     @Valid @RequestBody(required = false) NoteBody body) {
        Defect d = writable(me, id);
        if (!isReporter(me, d) && !access.isManager(me, d.getProjectId())) throw Access.forbidden("Only the reporter or a Test Manager can close a defect");
        if (d.getStatus() == DefectStatus.CLOSED) return detail(me, d);
        String note = body == null ? null : Access.clean(body.note());
        boolean wasFixed = d.getStatus() == DefectStatus.FIXED;
        d.setStatus(DefectStatus.CLOSED);
        events.save(new DefectEvent(d.getId(), me.getId(), "CLOSED", note));
        if (wasFixed) withdrawRetest(d, me, "Defect closed by " + me.getName() + " without a retest");
        notifier.send(d.getAssigneeId(), me.getId(), "DEFECT_CLOSED", keyOf(d) + " was closed by " + me.getName(),
                note == null ? d.getTitle() : note, link(d));
        return detail(me, d);
    }

    @PostMapping("/defects/{id}/reopen")
    public Map<String, Object> reopen(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                                      @Valid @RequestBody NoteBody body) {
        Defect d = writable(me, id);
        if (!isReporter(me, d) && !access.isManager(me, d.getProjectId())) throw Access.forbidden("Only the reporter or a Test Manager can reopen a defect");
        if (d.getStatus() != DefectStatus.FIXED && d.getStatus() != DefectStatus.CLOSED) throw Access.conflict("Only fixed or closed defects can be reopened");
        String note = Access.required(body == null ? null : body.note(), "A reason for reopening");
        boolean wasFixed = d.getStatus() == DefectStatus.FIXED;
        reopenWith(d, me, "REOPENED", note);
        if (wasFixed) withdrawRetest(d, me, "Defect reopened by " + me.getName() + " before the retest");
        return detail(me, d);
    }

    @PostMapping("/defects/{id}/comments")
    public Map<String, Object> comment(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                                       @Valid @RequestBody NoteBody body) {
        Defect d = writable(me, id);
        String note = Access.required(body == null ? null : body.note(), "Comment");
        events.save(new DefectEvent(d.getId(), me.getId(), "COMMENT", note));
        d.touch();
        notifier.send(java.util.Arrays.asList(d.getReportedBy(), d.getAssigneeId()), me.getId(),
                "DEFECT_COMMENT", me.getName() + " commented on " + keyOf(d), note, link(d));
        return detail(me, d);
    }

    // ---------------------------------------------------------------- called by RunController

    /** A result was recorded on a retest item: pass closes its defects, fail sends them back to the developer. */
    public void onRetestResult(TestRunItem item, Result result, String comment, AppUser me) {
        if (result != Result.PASSED && result != Result.FAILED) return;
        for (Defect d : defects.findByRetestItemId(item.getId())) {
            if (d.getStatus() != DefectStatus.FIXED) continue;
            if (result == Result.PASSED) {
                d.setStatus(DefectStatus.CLOSED);
                events.save(new DefectEvent(d.getId(), me.getId(), "RETEST_PASSED", comment));
                notifier.send(d.getAssigneeId(), me.getId(), "DEFECT_VERIFIED", keyOf(d) + " passed retest and is closed",
                        me.getName() + " verified the fix", link(d));
            } else {
                reopenWith(d, me, "RETEST_FAILED", comment);
            }
        }
    }

    /**
     * Completes a retest run once nothing in it is waiting: every case has a result and no defect in it is still
     * waiting for its verdict. A later fix reopens the same run. Returns true if the run was completed now.
     */
    public boolean settleRetestRun(TestRun r) {
        if (r.getKind() != RunKind.RETEST || r.getStatus() == RunStatus.COMPLETED) return false;
        List<TestRunItem> its = items.findByRunId(r.getId());
        if (its.isEmpty()) return false;
        boolean untested = its.stream().anyMatch(i -> i.getResult() == Result.UNTESTED || i.getResult() == Result.RETEST);
        if (untested) return false;
        boolean awaiting = defects.findByRetestItemIdIn(its.stream().map(TestRunItem::getId).toList()).stream()
                .anyMatch(d -> d.getStatus() == DefectStatus.FIXED);
        if (awaiting) return false;
        r.setStatus(RunStatus.COMPLETED);
        r.setClosedAt(java.time.Instant.now());
        return true;
    }

    /** Cleans up retest runs left open by earlier versions (a failed retest never completed its run). */
    @org.springframework.context.event.EventListener(org.springframework.boot.context.event.ApplicationReadyEvent.class)
    public void settleOpenRetestRuns() {
        runs.findAll().stream().filter(r -> r.getKind() == RunKind.RETEST).forEach(this::settleRetestRun);
    }

    /** True if the case in this run already has a defect that isn't closed (logged from it or being retested in it). */
    public boolean hasActiveDefect(Long itemId) {
        return defects.findByRunItemIdInOrRetestItemIdIn(List.of(itemId), List.of(itemId)).stream()
                .anyMatch(d -> d.getStatus() != DefectStatus.CLOSED);
    }

    /** Light defect refs for the cases of one run. */
    public List<Map<String, Object>> forItems(Collection<Long> itemIds) {
        if (itemIds.isEmpty()) return List.of();
        List<Defect> list = defects.findByRunItemIdInOrRetestItemIdIn(itemIds, itemIds);
        Map<Long, Project> projById = projects.findAllById(list.stream().map(Defect::getProjectId).collect(Collectors.toSet()))
                .stream().collect(Collectors.toMap(Project::getId, Function.identity()));
        Set<Long> ids = new HashSet<>(itemIds);
        Map<Long, Dto.UserRef> refs = access.userRefs(list.stream().map(Defect::getAssigneeId).collect(Collectors.toSet()));
        return list.stream().sorted(Comparator.comparing(Defect::getNumber)).map(d -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", d.getId());
            m.put("key", key(projById.get(d.getProjectId()), d));
            m.put("title", d.getTitle());
            m.put("status", d.getStatus());
            m.put("severity", d.getSeverity());
            m.put("itemId", ids.contains(d.getRunItemId()) ? d.getRunItemId() : d.getRetestItemId());
            m.put("assignee", d.getAssigneeId() == null ? null : refs.get(d.getAssigneeId()));
            return m;
        }).toList();
    }

    // ---------------------------------------------------------------- helpers

    private void reopenWith(Defect d, AppUser me, String kind, String note) {
        d.setStatus(DefectStatus.REOPENED);
        events.save(new DefectEvent(d.getId(), me.getId(), kind, note));
        String why = "RETEST_FAILED".equals(kind) ? " failed retest" : " was reopened";
        notifier.send(d.getAssigneeId() != null ? List.of(d.getAssigneeId()) : developerIds(d.getProjectId()), me.getId(),
                "DEFECT_REOPENED", keyOf(d) + why, me.getName() + (note == null ? "" : ": " + note), link(d));
    }

    /**
     * The defect left FIXED without a retest verdict (closed or reopened by hand): take its case out of the
     * tester's queue so the retest run doesn't stay open forever, then let the run complete if nothing else waits.
     */
    private void withdrawRetest(Defect d, AppUser me, String why) {
        if (d.getRetestItemId() == null) return;
        TestRunItem ri = items.findById(d.getRetestItemId()).orElse(null);
        if (ri == null) return;
        boolean othersWaiting = defects.findByRetestItemId(ri.getId()).stream()
                .anyMatch(o -> !o.getId().equals(d.getId()) && o.getStatus() == DefectStatus.FIXED);
        boolean pending = ri.getResult() == Result.UNTESTED || ri.getResult() == Result.RETEST;
        if (pending && !othersWaiting) {
            ri.record(Result.SKIPPED, why, null, me.getId());
            history.save(new TestRunItemHistory(ri));
        }
        runs.findById(ri.getRunId()).ifPresent(this::settleRetestRun);
    }

    /**
     * Adds the defect's case to the open retest run of the run it was found in (making one if needed), assigned
     * to the reporter. Retests of retests stay under the original routine run.
     */
    private TestRunItem queueRetest(Defect d) {
        TestRun source = runs.findById(d.getRunId()).orElse(null);
        Long parentId = source == null ? null
                : source.getKind() == RunKind.RETEST && source.getParentRunId() != null ? source.getParentRunId() : source.getId();
        TestRun parent = parentId == null ? null : runs.findById(parentId).orElse(null);

        // One retest sub-run per routine run: it completes when nothing is waiting and reopens for the next fix.
        TestRun rr = parentId == null ? null
                : runs.findByParentRunIdAndKindOrderByCreatedAtDesc(parentId, RunKind.RETEST).stream().findFirst().orElse(null);
        if (rr == null) {
            String name = "Retest: " + (parent == null ? "fixed defects" : parent.getName());
            rr = new TestRun(d.getProjectId(), name.length() > 200 ? name.substring(0, 200) : name, d.getReportedBy());
            rr.setKind(RunKind.RETEST);
            rr.setParentRunId(parentId);
            if (parent != null) rr.setBuild(parent.getBuild());
            rr.setDescription("Cases whose defects a developer has fixed. Passing a case closes its defect; failing it reopens the defect.");
            rr = runs.save(rr);
        }
        if (rr.getStatus() == RunStatus.COMPLETED) {
            rr.setStatus(RunStatus.IN_PROGRESS);
            rr.setClosedAt(null);
        }
        Long runId = rr.getId();
        if (team.findByRunId(runId).stream().noneMatch(m -> m.getUserId().equals(d.getReportedBy()))) {
            team.save(new TestRunMember(runId, d.getReportedBy()));
        }
        TestCase c = cases.findById(d.getTestCaseId()).orElseThrow(() -> Access.notFound("Test case"));
        TestRunItem item = items.findByRunIdAndTestCaseId(runId, c.getId()).orElse(null);
        if (item == null) {
            item = new TestRunItem(runId, c.getId(), c.getVersion());
            item.setAssigneeId(d.getReportedBy());
            item = items.save(item);
        } else {
            item.resetForRetest(d.getReportedBy(), c.getVersion());
        }
        return item;
    }

    private Defect load(AppUser me, Long id) {
        Defect d = defects.findById(id).orElseThrow(() -> Access.notFound("Defect"));
        access.project(me, d.getProjectId());
        return d;
    }

    private Defect writable(AppUser me, Long id) {
        Defect d = load(me, id);
        access.openProject(me, d.getProjectId());
        return d;
    }

    private boolean isReporter(AppUser me, Defect d) {
        return me.getId().equals(d.getReportedBy());
    }

    /** The assigned developer, or any developer on the project while nobody is assigned. */
    private boolean canWorkOn(AppUser me, Defect d) {
        if (me.getId().equals(d.getAssigneeId())) return true;
        return d.getAssigneeId() == null && access.isDeveloper(me, d.getProjectId());
    }

    private List<Long> developerIds(Long pid) {
        return members.findByProjectId(pid).stream().filter(m -> m.getRole() == Role.DEVELOPER).map(ProjectMember::getUserId).toList();
    }

    private void requireDeveloper(Long pid, Long userId) {
        if (!developerIds(pid).contains(userId)) throw Access.bad("Defects can only be assigned to a developer on this project");
    }

    private String keyOf(Defect d) {
        return key(projects.findById(d.getProjectId()).orElseThrow(), d);
    }

    private static String link(Defect d) {
        return "/defects/" + d.getId();
    }

    private List<Dto.DefectSummary> summaries(List<Defect> list) {
        if (list.isEmpty()) return List.of();
        Map<Long, Project> projById = projects.findAllById(list.stream().map(Defect::getProjectId).collect(Collectors.toSet()))
                .stream().collect(Collectors.toMap(Project::getId, Function.identity()));
        Map<Long, TestCase> caseById = cases.findAllById(list.stream().map(Defect::getTestCaseId).collect(Collectors.toSet()))
                .stream().collect(Collectors.toMap(TestCase::getId, Function.identity()));
        Map<Long, TestRun> runById = runs.findAllById(list.stream().map(Defect::getRunId).collect(Collectors.toSet()))
                .stream().collect(Collectors.toMap(TestRun::getId, Function.identity()));
        Set<Long> userIds = new HashSet<>();
        list.forEach(d -> {
            userIds.add(d.getReportedBy());
            userIds.add(d.getAssigneeId());
        });
        Map<Long, Dto.UserRef> refs = access.userRefs(userIds);
        return list.stream().map(d -> {
            Project p = projById.get(d.getProjectId());
            TestCase c = caseById.get(d.getTestCaseId());
            TestRun r = runById.get(d.getRunId());
            return new Dto.DefectSummary(d.getId(), key(p, d), p.getId(), p.getKey(), d.getTitle(), d.getSeverity(),
                    d.getStatus(), d.getTestCaseId(), c == null ? null : CaseController.key(p, c), c == null ? null : c.getTitle(),
                    d.getRunId(), r == null ? null : r.getName(), d.getRunItemId(), d.getRetestRunId(), d.getRetestItemId(),
                    refs.get(d.getReportedBy()), refs.get(d.getAssigneeId()), d.getCreatedAt(), d.getUpdatedAt());
        }).toList();
    }

    private Map<String, Object> detail(AppUser me, Defect d) {
        Project p = projects.findById(d.getProjectId()).orElseThrow();
        Dto.DefectSummary s = summaries(List.of(d)).get(0);
        TestRunItem source = items.findById(d.getRunItemId()).orElse(null);
        TestCase c = cases.findById(d.getTestCaseId()).orElse(null);
        int version = source != null ? source.getCaseVersion() : c == null ? 0 : c.getVersion();
        var snap = c == null ? Optional.<TestCaseVersion>empty() : versions.findByTestCaseIdAndVersion(c.getId(), version);

        List<DefectEvent> evs = events.findByDefectIdOrderByCreatedAtAsc(d.getId());
        Map<Long, Dto.UserRef> refs = access.userRefs(evs.stream().map(DefectEvent::getUserId).toList());

        boolean ro = p.isArchived();
        boolean manager = access.isManager(me, p.getId());
        boolean reporter = isReporter(me, d);
        boolean dev = access.isDeveloper(me, p.getId());
        DefectStatus st = d.getStatus();
        boolean workable = st == DefectStatus.OPEN || st == DefectStatus.IN_PROGRESS || st == DefectStatus.REOPENED;
        Map<String, Object> perms = new LinkedHashMap<>();
        perms.put("canStart", !ro && canWorkOn(me, d) && (st == DefectStatus.OPEN || st == DefectStatus.REOPENED));
        perms.put("canFix", !ro && workable && (canWorkOn(me, d) || manager));
        perms.put("canClose", !ro && st != DefectStatus.CLOSED && (reporter || manager));
        perms.put("canReopen", !ro && (st == DefectStatus.FIXED || st == DefectStatus.CLOSED) && (reporter || manager));
        perms.put("canAssign", !ro && st != DefectStatus.CLOSED && (reporter || manager));
        perms.put("canEdit", !ro && st != DefectStatus.CLOSED && (reporter || manager));
        perms.put("canComment", !ro);
        perms.put("isDeveloper", dev);

        Map<String, Object> caseView = new LinkedHashMap<>();
        if (c != null) {
            caseView.put("id", c.getId());
            caseView.put("key", CaseController.key(p, c));
            caseView.put("title", snap.map(TestCaseVersion::getTitle).orElse(c.getTitle()));
            caseView.put("preconditions", snap.map(TestCaseVersion::getPreconditions).orElse(c.getPreconditions()));
            caseView.put("steps", snap.map(TestCaseVersion::getSteps).orElse(c.getSteps()));
            caseView.put("version", version);
        }

        Map<String, Object> failure = null;
        if (source != null) {
            failure = new LinkedHashMap<>();
            failure.put("result", source.getResult());
            failure.put("comment", source.getComment());
            failure.put("bugLink", source.getBugLink());
            failure.put("os", source.getOs());
            failure.put("browser", source.getBrowser());
            failure.put("executedAt", source.getExecutedAt());
            failure.put("executedBy", access.userRef(source.getExecutedBy()));
        }

        Map<String, Object> retest = null;
        if (d.getRetestItemId() != null) {
            TestRunItem ri = items.findById(d.getRetestItemId()).orElse(null);
            TestRun rr = d.getRetestRunId() == null ? null : runs.findById(d.getRetestRunId()).orElse(null);
            if (ri != null && rr != null) {
                retest = new LinkedHashMap<>();
                retest.put("runId", rr.getId());
                retest.put("runName", rr.getName());
                retest.put("itemId", ri.getId());
                retest.put("result", ri.getResult());
                retest.put("assignee", access.userRef(ri.getAssigneeId()));
            }
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("defect", s);
        out.put("description", d.getDescription());
        out.put("fixNote", d.getFixNote());
        out.put("fixedAt", d.getFixedAt());
        out.put("closedAt", d.getClosedAt());
        out.put("projectName", p.getName());
        out.put("archived", ro);
        out.put("case", caseView);
        out.put("failure", failure);
        out.put("retest", retest);
        out.put("events", evs.stream().map(e -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", e.getId());
            m.put("kind", e.getKind());
            m.put("note", e.getNote());
            m.put("user", refs.get(e.getUserId()));
            m.put("at", e.getCreatedAt());
            return m;
        }).toList());
        out.put("permissions", perms);
        return out;
    }
}
