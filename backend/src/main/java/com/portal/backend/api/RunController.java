package com.portal.backend.api;

import com.portal.backend.auth.AppUser;
import com.portal.backend.auth.AuthInterceptor;
import com.portal.backend.domain.*;
import com.portal.backend.domain.Enums.*;
import com.portal.backend.domain.Repos.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.SqlParameterValue;
import org.springframework.jdbc.core.support.SqlBinaryValue;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.sql.Types;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api")
@Transactional
public class RunController {

    private final Access access;
    private final ProjectRepo projects;
    private final ProjectMemberRepo projectMembers;
    private final ModuleRepo modules;
    private final TestCaseRepo cases;
    private final TestCaseVersionRepo versions;
    private final TestRunRepo runs;
    private final TestRunMemberRepo team;
    private final TestRunItemRepo items;
    private final TestRunItemHistoryRepo history;
    private final AttachmentRepo attachments;
    private final JdbcTemplate jdbc;
    private final com.portal.backend.auth.AppUserRepository users;

    public RunController(Access access, ProjectRepo projects, ProjectMemberRepo projectMembers, ModuleRepo modules,
                         TestCaseRepo cases, TestCaseVersionRepo versions, TestRunRepo runs, TestRunMemberRepo team,
                         TestRunItemRepo items, TestRunItemHistoryRepo history, AttachmentRepo attachments, JdbcTemplate jdbc,
                         com.portal.backend.auth.AppUserRepository users) {
        this.attachments = attachments;
        this.jdbc = jdbc;
        this.users = users;
        this.access = access;
        this.projects = projects;
        this.projectMembers = projectMembers;
        this.modules = modules;
        this.cases = cases;
        this.versions = versions;
        this.runs = runs;
        this.team = team;
        this.items = items;
        this.history = history;
    }

    // ---- request bodies ----

    public enum TagMatch { ANY, ALL }

    /** How to pick cases: the union of modules, tags and single cases, then the filters. */
    /** A null inside moduleIds picks the cases that have no module. */
    public record Selection(List<Long> moduleIds, List<String> tags, TagMatch tagMatch, List<Long> caseIds,
                            List<Priority> priorities, List<String> excludeTags) {}

    public record CreateRun(@NotBlank @Size(max = 200) String name, @Size(max = 5000) String description,
                            @Size(max = 100) String build, LocalDate dueDate, @NotNull List<Long> caseIds,
                            List<Long> teamIds) {}

    public record UpdateRun(@NotBlank @Size(max = 200) String name, @Size(max = 5000) String description,
                            @Size(max = 100) String build, LocalDate dueDate) {}

    public record Ids(@NotNull List<Long> ids) {}

    public record Assignment(@NotNull Long itemId, Long userId) {}

    public record Assignments(@NotNull List<Assignment> assignments) {}

    /** A pasted or uploaded screenshot, sent as a data URL ("data:image/png;base64,..."). */
    public record Upload(@Size(max = 255) String name, @NotBlank String dataUrl) {}

    public record ResultBody(@NotNull Result result, @Size(max = 10000) String comment, @Size(max = 500) String bugLink,
                             @Size(max = 2000) @Pattern(regexp = "(?i)\\s*(https?://\\S+\\s*)?", message = "must start with http:// or https://") String videoLink,
                             @Size(max = 60) String os, @Size(max = 60) String browser,
                             @Size(max = MAX_ATTACHMENTS, message = "can hold at most 10 screenshots") List<@Valid Upload> attachments) {}

    /** One CSV row of a past run: which run, which case (by key, e.g. SHOP-12) and its result. */
    public record PastRow(@NotBlank @Size(max = 200) String run, @Size(max = 100) String build, @NotBlank String caseKey,
                          @NotNull Result result, @Size(max = 10000) String comment, @Size(max = 500) String bugLink,
                          @Size(max = 60) String os, @Size(max = 60) String browser,
                          String executedBy, Instant executedAt) {}

    public record PastRuns(@NotNull @Size(min = 1, max = 5000) List<@Valid PastRow> rows) {}

    private static final Set<String> IMAGE_TYPES = Set.of("image/png", "image/jpeg", "image/gif", "image/webp");
    private static final String NO_MODULE = "No module";
    private static final int MAX_IMAGE_BYTES = 5 * 1024 * 1024;
    private static final Set<String> VIDEO_TYPES = Set.of("video/mp4", "video/webm", "video/quicktime");
    // shortcut: videos live in Postgres (25 MB each, see application.properties), move them to object storage when it fills up
    private static final int MAX_ATTACHMENTS = 10;

    // ---- runs in a project ----

    @GetMapping("/projects/{pid}/runs")
    @Transactional(readOnly = true)
    public List<Dto.RunSummary> list(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long pid) {
        access.project(me, pid);
        return summaries(me, runs.findByProjectIdOrderByCreatedAtDesc(pid));
    }

    @PostMapping("/projects/{pid}/runs/preview")
    @Transactional(readOnly = true)
    public List<Dto.CaseSummary> preview(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long pid,
                                         @RequestBody Selection sel) {
        Project p = access.project(me, pid);
        List<TestModule> mods = modules.findByProjectIdOrderByNameAsc(pid);
        Map<Long, String> modNames = mods.stream().collect(Collectors.toMap(TestModule::getId, TestModule::getName));
        Map<Long, String> modPaths = paths(mods);
        return select(pid, sel, mods).stream()
                .sorted(Comparator.comparing((TestCase c) -> modPaths.getOrDefault(c.getModuleId(), ""))
                        .thenComparingInt(TestCase::getNumber))
                .map(c -> CaseController.summary(p, c, modNames))
                .toList();
    }

    @PostMapping("/projects/{pid}/runs")
    @ResponseStatus(HttpStatus.CREATED)
    public Dto.RunSummary create(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long pid,
                                 @Valid @RequestBody CreateRun body) {
        access.writableProject(me, pid);
        List<TestCase> picked = activeCasesOf(pid, body.caseIds());
        if (picked.isEmpty()) throw Access.bad("Pick at least one test case");

        TestRun r = new TestRun(pid, body.name().trim(), me.getId());
        r.setDescription(Access.clean(body.description()));
        r.setBuild(Access.clean(body.build()));
        r.setDueDate(body.dueDate());
        r = runs.save(r);
        for (TestCase c : picked) items.save(new TestRunItem(r.getId(), c.getId(), c.getVersion()));
        if (body.teamIds() != null) setTeam(r, body.teamIds());
        return summaries(me, List.of(r)).get(0);
    }

    // ---- one run ----

    @GetMapping("/runs/{id}")
    @Transactional(readOnly = true)
    public Map<String, Object> get(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id) {
        return detail(me, access.run(me, id));
    }

    @PutMapping("/runs/{id}")
    public Map<String, Object> update(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                                      @Valid @RequestBody UpdateRun body) {
        TestRun r = access.run(me, id);
        requireCreatorOrManager(me, r);
        access.writableProject(me, r.getProjectId());
        r.setName(body.name().trim());
        r.setDescription(Access.clean(body.description()));
        r.setBuild(Access.clean(body.build()));
        r.setDueDate(body.dueDate());
        return detail(me, r);
    }

    @DeleteMapping("/runs/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id) {
        TestRun r = access.run(me, id);
        if (!access.isManager(me, r.getProjectId())) throw Access.forbidden("Only a Test Manager can delete runs");
        access.writableProject(me, r.getProjectId());
        List<Long> itemIds = items.findByRunId(id).stream().map(TestRunItem::getId).toList();
        if (!itemIds.isEmpty()) {
            attachments.deleteByItemIdIn(itemIds);
            history.deleteByItemIdIn(itemIds);
        }
        items.deleteByRunId(id);
        team.deleteByRunId(id);
        runs.delete(r);
    }

    /** Adds more cases to an existing run (the run doesn't follow its tag rule by itself). */
    @PostMapping("/runs/{id}/cases")
    public Map<String, Object> addCases(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                                        @Valid @RequestBody Ids body) {
        TestRun r = openRun(me, id);
        requireCreatorOrManager(me, r);
        Set<Long> already = items.findByRunId(id).stream().map(TestRunItem::getTestCaseId).collect(Collectors.toSet());
        for (TestCase c : activeCasesOf(r.getProjectId(), body.ids())) {
            if (!already.contains(c.getId())) items.save(new TestRunItem(id, c.getId(), c.getVersion()));
        }
        return detail(me, r);
    }

    /** Removes cases that haven't been executed yet; executed ones are history and stay. */
    @PostMapping("/runs/{id}/items/remove")
    public Map<String, Object> removeItems(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                                           @Valid @RequestBody Ids body) {
        TestRun r = openRun(me, id);
        requireCreatorOrManager(me, r);
        Set<Long> ids = new HashSet<>(body.ids());
        for (TestRunItem i : items.findByRunId(id)) {
            if (!ids.contains(i.getId())) continue;
            if (i.getExecutedAt() != null) throw Access.conflict("Cases that already have a result can't be removed");
            items.delete(i);
        }
        return detail(me, r);
    }

    /** Sets the run's team. Cases assigned to someone who leaves the team become unassigned. */
    @PutMapping("/runs/{id}/team")
    public Map<String, Object> putTeam(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                                       @Valid @RequestBody Ids body) {
        TestRun r = openRun(me, id);
        requireCreatorOrManager(me, r);
        setTeam(r, body.ids());
        return detail(me, r);
    }

    @PutMapping("/runs/{id}/assignments")
    public Map<String, Object> assign(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                                      @Valid @RequestBody Assignments body) {
        TestRun r = openRun(me, id);
        Set<Long> teamIds = teamIds(id);
        Map<Long, TestRunItem> byId = items.findByRunId(id).stream().collect(Collectors.toMap(TestRunItem::getId, Function.identity()));
        for (Assignment a : body.assignments()) {
            TestRunItem i = byId.get(a.itemId());
            if (i == null) throw Access.bad("Case is not in this run");
            if (a.userId() != null && !teamIds.contains(a.userId())) throw Access.bad("Assignees must be on the run's team");
            i.setAssigneeId(a.userId());
        }
        return detail(me, r);
    }

    @PostMapping("/runs/{id}/close")
    public Map<String, Object> close(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id) {
        TestRun r = access.run(me, id);
        requireCreatorOrManager(me, r);
        access.writableProject(me, r.getProjectId());
        if (r.getStatus() == RunStatus.COMPLETED) return detail(me, r);
        long untested = items.findByRunId(id).stream().filter(i -> i.getResult() == Result.UNTESTED).count();
        if (untested > 0) throw Access.conflict(untested + (untested == 1 ? " case is" : " cases are") + " still untested");
        r.setStatus(RunStatus.COMPLETED);
        r.setClosedAt(Instant.now());
        return detail(me, r);
    }

    @PostMapping("/runs/{id}/reopen")
    public Map<String, Object> reopen(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id) {
        TestRun r = access.run(me, id);
        if (!access.isManager(me, r.getProjectId())) throw Access.forbidden("Only a Test Manager can reopen a run");
        access.writableProject(me, r.getProjectId());
        if (r.getStatus() == RunStatus.COMPLETED) {
            r.setStatus(RunStatus.IN_PROGRESS);
            r.setClosedAt(null);
        }
        return detail(me, r);
    }

    // ---- executing a case ----

    @GetMapping("/run-items/{id}")
    @Transactional(readOnly = true)
    public Map<String, Object> item(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id) {
        TestRunItem i = items.findById(id).orElseThrow(() -> Access.notFound("Run item"));
        access.run(me, i.getRunId());
        return itemDetail(me, i);
    }

    @PostMapping("/run-items/{id}/result")
    public Map<String, Object> record(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                                      @Valid @RequestBody ResultBody body) {
        TestRunItem i = items.findById(id).orElseThrow(() -> Access.notFound("Run item"));
        TestRun r = openRun(me, i.getRunId());
        if (body.result() == Result.UNTESTED) throw Access.bad("Pick a result");
        String comment = Access.clean(body.comment());
        if (body.result() == Result.FAILED && comment == null) throw Access.bad("Add a comment saying what failed");
        if (body.result() == Result.BLOCKED && comment == null) throw Access.bad("Add the reason it is blocked");
        List<Upload> ups = body.attachments() == null ? List.of() : body.attachments();
        List<byte[]> decoded = ups.stream().map(RunController::decodeImage).toList(); // validate before saving anything
        i.record(body.result(), comment, Access.clean(body.bugLink()),
                Access.clean(body.os()), Access.clean(body.browser()), me.getId(), Instant.now());
        TestRunItemHistory h = history.save(new TestRunItemHistory(i, Access.clean(body.videoLink())));
        for (int k = 0; k < ups.size(); k++) {
            String type = ups.get(k).dataUrl().substring(5, ups.get(k).dataUrl().indexOf(';'));
            String name = Objects.requireNonNullElse(Access.clean(ups.get(k).name()), "screenshot-" + (k + 1));
            attachments.save(new Attachment(i.getId(), h.getId(), name, type, decoded.get(k), me.getId()));
        }
        if (r.getStatus() == RunStatus.NOT_STARTED) r.setStatus(RunStatus.IN_PROGRESS);
        return itemDetail(me, i);
    }

    /**
     * Adds a video to an attempt just recorded. Unlike a screenshot it never sits in memory: Tomcat spools the upload
     * to disk and it streams from there into Postgres. Allowed even if the run was closed while it uploaded.
     */
    @PostMapping("/run-attempts/{id}/videos")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void addVideo(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                         @RequestParam MultipartFile file) throws IOException {
        TestRunItemHistory h = history.findById(id).orElseThrow(() -> Access.notFound("Result"));
        TestRunItem i = items.findById(h.getItemId()).orElseThrow(() -> Access.notFound("Result"));
        access.writableProject(me, access.run(me, i.getRunId()).getProjectId());
        if (!me.getId().equals(h.getExecutedBy())) throw Access.forbidden("Only the person who recorded this result can add a video to it");
        String type = file.getContentType();
        if (type == null || !VIDEO_TYPES.contains(type)) throw Access.bad("Videos must be MP4, WebM or MOV files");
        if (file.isEmpty()) throw Access.bad("The video is empty");
        if (attachments.countByHistoryId(id) >= MAX_ATTACHMENTS) throw Access.bad("A result can hold at most 10 files");
        String name = Objects.requireNonNullElse(Access.clean(file.getOriginalFilename()), "video");
        try (InputStream in = file.getInputStream()) {
            jdbc.update("insert into run_item_attachments (item_id, history_id, name, content_type, data, uploaded_by, created_at) values (?, ?, ?, ?, ?, ?, now())",
                    i.getId(), id, name.substring(0, Math.min(name.length(), 255)), type,
                    new SqlParameterValue(Types.BINARY, new SqlBinaryValue(in, file.getSize())), me.getId());
        }
    }

    /** One screenshot as a data URL, so the page can show it with a normal authenticated API call. */
    @GetMapping("/attachments/{id}")
    @Transactional(readOnly = true)
    public Map<String, Object> attachment(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id) {
        Attachment a = attachments.findById(id).orElseThrow(() -> Access.notFound("Attachment"));
        TestRunItem i = items.findById(a.getItemId()).orElseThrow(() -> Access.notFound("Attachment"));
        access.run(me, i.getRunId());
        return Map.of("id", a.getId(), "name", a.getName(),
                "dataUrl", "data:" + a.getContentType() + ";base64," + Base64.getEncoder().encodeToString(a.getData()));
    }

    static byte[] decodeImage(Upload u) {
        String url = u.dataUrl();
        int semi = url.indexOf(';'), comma = url.indexOf(',');
        if (!url.startsWith("data:") || semi < 0 || comma < semi || !url.startsWith(";base64", semi)
                || !IMAGE_TYPES.contains(url.substring(5, semi))) {
            throw Access.bad("Screenshots must be PNG, JPEG, GIF or WebP images");
        }
        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(url.substring(comma + 1));
        } catch (IllegalArgumentException e) {
            throw Access.bad("A screenshot could not be read");
        }
        if (bytes.length > MAX_IMAGE_BYTES) throw Access.bad("Each screenshot can be at most 5 MB");
        return bytes;
    }

    // ---- importing past runs ----

    /**
     * Creates one completed run per distinct run name, with each row's recorded result.
     * All-or-nothing: any bad row rejects the whole file.
     */
    @PostMapping("/projects/{pid}/runs/import")
    public Map<String, Object> importRuns(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long pid,
                                          @Valid @RequestBody PastRuns body) {
        Project p = access.writableProject(me, pid);
        Map<String, TestCase> byKey = cases.findByProjectIdOrderByNumberAsc(pid).stream()
                .collect(Collectors.toMap(c -> CaseController.key(p, c).toUpperCase(), Function.identity()));
        Set<Long> memberIds = projectMembers.findByProjectId(pid).stream().map(ProjectMember::getUserId).collect(Collectors.toSet());
        Map<String, Long> userByEmail = new HashMap<>();
        Map<String, List<PastRow>> byRun = new LinkedHashMap<>();

        for (int n = 0; n < body.rows().size(); n++) {
            PastRow row = body.rows().get(n);
            String where = "Row " + (n + 2) + ": "; // +2: rows count from 1 and the CSV header is row 1
            if (!byKey.containsKey(row.caseKey().trim().toUpperCase())) throw Access.bad(where + "no case " + row.caseKey() + " in this project");
            if (row.result() == Result.UNTESTED) throw Access.bad(where + "result can't be Untested");
            String email = Access.clean(row.executedBy());
            if (email != null && !userByEmail.containsKey(email.toLowerCase())) {
                AppUser u = users.findByEmailIgnoreCase(email).filter(x -> memberIds.contains(x.getId()))
                        .orElseThrow(() -> Access.bad(where + email + " is not a member of this project"));
                userByEmail.put(email.toLowerCase(), u.getId());
            }
            byRun.computeIfAbsent(row.run().trim(), k -> new ArrayList<>()).add(row);
        }

        Instant now = Instant.now();
        for (var e : byRun.entrySet()) {
            List<PastRow> rows = e.getValue();
            TestRun r = new TestRun(pid, e.getKey(), me.getId());
            r.setBuild(rows.stream().map(x -> Access.clean(x.build())).filter(Objects::nonNull).findFirst().orElse(null));
            r.setCreatedAt(rows.stream().map(PastRow::executedAt).filter(Objects::nonNull).min(Comparator.naturalOrder()).orElse(now));
            r.setClosedAt(rows.stream().map(PastRow::executedAt).filter(Objects::nonNull).max(Comparator.naturalOrder()).orElse(now));
            r.setStatus(RunStatus.COMPLETED);
            r = runs.save(r);
            Set<Long> seen = new HashSet<>(), people = new LinkedHashSet<>();
            for (PastRow row : rows) {
                TestCase c = byKey.get(row.caseKey().trim().toUpperCase());
                if (!seen.add(c.getId())) throw Access.bad("Run \"" + e.getKey() + "\" lists " + row.caseKey() + " twice");
                String email = Access.clean(row.executedBy());
                Long by = email == null ? me.getId() : userByEmail.get(email.toLowerCase());
                people.add(by);
                TestRunItem i = new TestRunItem(r.getId(), c.getId(), c.getVersion());
                i.setAssigneeId(by);
                i.record(row.result(), Access.clean(row.comment()), Access.clean(row.bugLink()),
                        Access.clean(row.os()), Access.clean(row.browser()), by,
                        row.executedAt() == null ? now : row.executedAt());
                i = items.save(i);
                history.save(new TestRunItemHistory(i));
            }
            for (Long u : people) team.save(new TestRunMember(r.getId(), u));
        }
        return Map.of("runs", byRun.size(), "results", body.rows().size());
    }

    // ---- dashboard ----

    @GetMapping("/me/dashboard")
    @Transactional(readOnly = true)
    public Map<String, Object> dashboard(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me) {
        // Archived projects are read-only, so their runs aren't work to do.
        Set<Long> visible = access.visibleProjects(me).stream().filter(p -> !p.isArchived()).map(Project::getId).collect(Collectors.toSet());
        Set<Long> openInMine = visible.isEmpty() ? Set.of() : runs.findByProjectIdIn(visible).stream()
                .filter(r -> r.getStatus() != RunStatus.COMPLETED).map(TestRun::getId).collect(Collectors.toSet());
        Set<Long> myRunIds = team.findByUserId(me.getId()).stream().map(TestRunMember::getRunId)
                .filter(openInMine::contains).collect(Collectors.toSet());
        List<TestRunItem> mine = openInMine.isEmpty() ? List.of() : items.findByAssigneeIdAndRunIdIn(me.getId(), openInMine);
        mine.forEach(i -> myRunIds.add(i.getRunId()));

        List<TestRun> myRuns = myRunIds.isEmpty() ? List.of() : runs.findByIdIn(myRunIds).stream()
                .sorted(Comparator.comparing(TestRun::getCreatedAt).reversed())
                .toList();
        Set<Long> openRunIds = myRuns.stream().map(TestRun::getId).collect(Collectors.toSet());

        // Every case waiting for me in open runs, critical first.
        Map<Long, TestRun> runById = myRuns.stream().collect(Collectors.toMap(TestRun::getId, Function.identity()));
        List<TestRunItem> queue = mine.stream()
                .filter(i -> openRunIds.contains(i.getRunId()))
                .filter(i -> i.getResult() == Result.UNTESTED || i.getResult() == Result.RETEST)
                .toList();
        Map<Long, TestCase> caseById = cases.findAllById(queue.stream().map(TestRunItem::getTestCaseId).toList()).stream()
                .collect(Collectors.toMap(TestCase::getId, Function.identity()));
        Map<Long, Project> projById = projects.findAllById(visible).stream().collect(Collectors.toMap(Project::getId, Function.identity()));

        List<Map<String, Object>> queueViews = queue.stream()
                .filter(i -> caseById.containsKey(i.getTestCaseId()))
                .sorted(Comparator.comparing((TestRunItem i) -> caseById.get(i.getTestCaseId()).getPriority())
                        .thenComparing(TestRunItem::getId))
                .limit(100)
                .map(i -> {
                    TestCase c = caseById.get(i.getTestCaseId());
                    TestRun r = runById.get(i.getRunId());
                    Project p = projById.get(r.getProjectId());
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("itemId", i.getId());
                    m.put("runId", r.getId());
                    m.put("runName", r.getName());
                    m.put("projectKey", p.getKey());
                    m.put("caseKey", CaseController.key(p, c));
                    m.put("title", c.getTitle());
                    m.put("priority", c.getPriority());
                    m.put("result", i.getResult());
                    m.put("dueDate", r.getDueDate());
                    return m;
                })
                .toList();

        Dto.Counts myTotals = Dto.Counts.of(mine.stream().filter(i -> openRunIds.contains(i.getRunId())).toList());

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("myRuns", summaries(me, myRuns));
        out.put("queue", queueViews);
        out.put("myTotals", myTotals);
        out.put("projectCount", visible.size());
        return out;
    }

    // ---- helpers ----

    private TestRun openRun(AppUser me, Long runId) {
        TestRun r = access.run(me, runId);
        access.writableProject(me, r.getProjectId());
        if (r.getStatus() == RunStatus.COMPLETED) throw Access.conflict("This run is completed. A Test Manager can reopen it");
        return r;
    }

    private void requireCreatorOrManager(AppUser me, TestRun r) {
        if (!me.getId().equals(r.getCreatedBy()) && !access.isManager(me, r.getProjectId())) {
            throw Access.forbidden("Only the run's creator or a Test Manager can do this");
        }
    }

    private void setTeam(TestRun r, List<Long> userIds) {
        Set<Long> allowed = projectMembers.findByProjectId(r.getProjectId()).stream()
                .map(ProjectMember::getUserId).collect(Collectors.toSet());
        Set<Long> wanted = new LinkedHashSet<>(userIds);
        for (Long u : wanted) if (!allowed.contains(u)) throw Access.bad("Only people on the project can be on a run's team");
        // Someone deactivated since the run was closed is dropped quietly: the page no longer offers them.
        wanted.retainAll(users.findAllById(wanted).stream().filter(AppUser::isActive).map(AppUser::getId).toList());
        team.deleteByRunId(r.getId());
        team.flush();
        wanted.forEach(u -> team.save(new TestRunMember(r.getId(), u)));
        for (TestRunItem i : items.findByRunId(r.getId())) {
            if (i.getAssigneeId() != null && !wanted.contains(i.getAssigneeId())) i.setAssigneeId(null);
        }
    }

    private Set<Long> teamIds(Long runId) {
        return team.findByRunId(runId).stream().map(TestRunMember::getUserId).collect(Collectors.toSet());
    }

    private List<TestCase> activeCasesOf(Long pid, Collection<Long> ids) {
        List<TestCase> list = cases.findAllById(ids.stream().filter(Objects::nonNull).collect(Collectors.toCollection(LinkedHashSet::new)));
        for (TestCase c : list) {
            if (!c.getProjectId().equals(pid)) throw Access.bad("A run can only contain cases from its own project");
            if (c.getStatus() != CaseStatus.ACTIVE) throw Access.bad("Archived cases can't be added to a run");
        }
        return list;
    }

    private List<TestCase> select(Long pid, Selection sel, List<TestModule> mods) {
        List<TestCase> active = cases.findByProjectIdOrderByNumberAsc(pid).stream()
                .filter(c -> c.getStatus() == CaseStatus.ACTIVE).toList();

        Set<Long> moduleIds = sel.moduleIds() == null || sel.moduleIds().isEmpty() ? Collections.emptySet() // unlike Set.of(), allows contains(null)
                : ModuleController.subtree(sel.moduleIds(), mods);
        Set<String> want = CaseController.normalizeTags(sel.tags());
        boolean all = sel.tagMatch() == TagMatch.ALL;
        Set<Long> single = sel.caseIds() == null ? Set.of() : new HashSet<>(sel.caseIds());
        Set<Priority> prios = sel.priorities() == null || sel.priorities().isEmpty() ? null : EnumSet.copyOf(sel.priorities());
        Set<String> exclude = CaseController.normalizeTags(sel.excludeTags());

        return active.stream()
                .filter(c -> {
                    Set<String> names = c.getTags().stream().map(Tag::getName).collect(Collectors.toSet());
                    boolean byTag = !want.isEmpty() && (all ? names.containsAll(want) : want.stream().anyMatch(names::contains));
                    return moduleIds.contains(c.getModuleId()) || byTag || single.contains(c.getId());
                })
                .filter(c -> prios == null || prios.contains(c.getPriority()))
                .filter(c -> exclude.isEmpty() || c.getTags().stream().noneMatch(t -> exclude.contains(t.getName())))
                .toList();
    }

    /** "Checkout / Payment / UPI" for sorting cases in tree order. */
    private static Map<Long, String> paths(List<TestModule> mods) {
        Map<Long, TestModule> byId = mods.stream().collect(Collectors.toMap(TestModule::getId, Function.identity()));
        Map<Long, String> out = new HashMap<>();
        for (TestModule m : mods) {
            Deque<String> parts = new ArrayDeque<>();
            TestModule cur = m;
            int guard = 0;
            while (cur != null && guard++ < 10) {
                parts.addFirst(cur.getName().toLowerCase());
                cur = cur.getParentId() == null ? null : byId.get(cur.getParentId());
            }
            out.put(m.getId(), String.join(" / ", parts));
        }
        return out;
    }

    private List<Dto.RunSummary> summaries(AppUser me, List<TestRun> list) {
        if (list.isEmpty()) return List.of();
        List<Long> ids = list.stream().map(TestRun::getId).toList();
        Map<Long, List<TestRunItem>> itemsByRun = items.findByRunIdIn(ids).stream().collect(Collectors.groupingBy(TestRunItem::getRunId));
        Map<Long, List<Long>> teamByRun = team.findByRunIdIn(ids).stream().collect(Collectors.groupingBy(
                TestRunMember::getRunId, Collectors.mapping(TestRunMember::getUserId, Collectors.toList())));
        Set<Long> userIds = new HashSet<>();
        teamByRun.values().forEach(userIds::addAll);
        list.forEach(r -> userIds.add(r.getCreatedBy()));
        Map<Long, Dto.UserRef> refs = access.userRefs(userIds);
        Map<Long, Project> projById = projects.findAllById(list.stream().map(TestRun::getProjectId).collect(Collectors.toSet()))
                .stream().collect(Collectors.toMap(Project::getId, Function.identity()));

        return list.stream().map(r -> {
            List<TestRunItem> its = itemsByRun.getOrDefault(r.getId(), List.of());
            Project p = projById.get(r.getProjectId());
            return new Dto.RunSummary(r.getId(), r.getProjectId(), p.getKey(), p.getName(), r.getName(), r.getBuild(),
                    r.getDueDate(), r.getStatus(), refs.get(r.getCreatedBy()), r.getCreatedAt(), r.getClosedAt(),
                    Dto.Counts.of(its),
                    Dto.Counts.of(its.stream().filter(i -> me.getId().equals(i.getAssigneeId())).toList()),
                    teamByRun.getOrDefault(r.getId(), List.of()).stream().map(refs::get).filter(Objects::nonNull).toList());
        }).toList();
    }

    private Map<String, Object> detail(AppUser me, TestRun r) {
        Project p = projects.findById(r.getProjectId()).orElseThrow();
        List<TestRunItem> its = items.findByRunId(r.getId());
        Map<Long, TestCase> caseById = cases.findAllById(its.stream().map(TestRunItem::getTestCaseId).toList()).stream()
                .collect(Collectors.toMap(TestCase::getId, Function.identity()));
        List<TestModule> mods = modules.findByProjectIdOrderByNameAsc(p.getId());
        Map<Long, String> modNames = mods.stream().collect(Collectors.toMap(TestModule::getId, TestModule::getName));
        modNames.put(null, NO_MODULE);
        Map<Long, String> modPaths = paths(mods);

        Set<Long> userIds = new HashSet<>(teamIds(r.getId()));
        its.forEach(i -> {
            userIds.add(i.getAssigneeId());
            userIds.add(i.getExecutedBy());
        });
        userIds.add(r.getCreatedBy());
        Map<Long, Dto.UserRef> refs = access.userRefs(userIds);

        List<Dto.RunItemView> views = its.stream()
                .filter(i -> caseById.containsKey(i.getTestCaseId()))
                .sorted(Comparator.comparing((TestRunItem i) -> modPaths.getOrDefault(caseById.get(i.getTestCaseId()).getModuleId(), ""))
                        .thenComparingInt(i -> caseById.get(i.getTestCaseId()).getNumber()))
                .map(i -> {
                    TestCase c = caseById.get(i.getTestCaseId());
                    return new Dto.RunItemView(i.getId(), c.getId(), CaseController.key(p, c), c.getTitle(), c.getModuleId(),
                            modNames.get(c.getModuleId()), c.getPriority(), c.getType(), CaseController.tagNames(c),
                            i.getCaseVersion(), c.getVersion(), refs.get(i.getAssigneeId()), i.getResult(), i.getComment(),
                            i.getBugLink(), refs.get(i.getExecutedBy()), i.getExecutedAt());
                })
                .toList();

        // Report breakdowns
        Map<Optional<Long>, List<TestRunItem>> byModule = its.stream().filter(i -> caseById.containsKey(i.getTestCaseId()))
                .collect(Collectors.groupingBy(i -> Optional.ofNullable(caseById.get(i.getTestCaseId()).getModuleId())));
        List<Dto.Breakdown> moduleBreakdown = byModule.entrySet().stream()
                .map(e -> new Dto.Breakdown(modNames.getOrDefault(e.getKey().orElse(null), "?"), e.getKey().orElse(null), Dto.Counts.of(e.getValue())))
                .sorted(Comparator.comparing(Dto.Breakdown::label, String.CASE_INSENSITIVE_ORDER))
                .toList();
        Map<Optional<Long>, List<TestRunItem>> byPerson = its.stream()
                .collect(Collectors.groupingBy(i -> Optional.ofNullable(i.getAssigneeId())));
        List<Dto.Breakdown> personBreakdown = byPerson.entrySet().stream()
                .map(e -> new Dto.Breakdown(e.getKey().map(id -> refs.get(id) == null ? "?" : refs.get(id).name()).orElse("Unassigned"),
                        e.getKey().orElse(null), Dto.Counts.of(e.getValue())))
                .sorted(Comparator.comparing((Dto.Breakdown b) -> b.id() == null).thenComparing(Dto.Breakdown::label, String.CASE_INSENSITIVE_ORDER))
                .toList();

        boolean manager = access.isManager(me, p.getId());
        boolean creator = me.getId().equals(r.getCreatedBy());
        boolean completed = r.getStatus() == RunStatus.COMPLETED;

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("run", summaries(me, List.of(r)).get(0));
        out.put("description", r.getDescription());
        out.put("items", views);
        out.put("byModule", moduleBreakdown);
        out.put("byPerson", personBreakdown);
        boolean ro = p.isArchived(); // archived projects are read-only
        out.put("permissions", Map.of(
                "canEdit", !ro && !completed && (creator || manager),
                "canClose", !ro && !completed && (creator || manager),
                "canReopen", !ro && completed && manager,
                "canDelete", !ro && manager,
                "canWork", !ro && !completed));
        out.put("archived", p.isArchived());
        return out;
    }

    private Map<String, Object> itemDetail(AppUser me, TestRunItem i) {
        TestCase c = cases.findById(i.getTestCaseId()).orElseThrow();
        Project p = projects.findById(c.getProjectId()).orElseThrow();
        TestRun r = runs.findById(i.getRunId()).orElseThrow();
        // Show the case as it was when it entered the run.
        var snap = versions.findByTestCaseIdAndVersion(c.getId(), i.getCaseVersion());
        List<TestRunItemHistory> attempts = history.findByItemIdOrderByExecutedAtDesc(i.getId());
        Map<Long, List<Map<String, Object>>> shots = attempts.isEmpty() ? Map.of() : attachments
                .listByHistoryIds(attempts.stream().map(TestRunItemHistory::getId).toList()).stream()
                .collect(Collectors.groupingBy(row -> (Long) row[2],
                        Collectors.mapping(row -> Map.<String, Object>of("id", row[0], "name", row[1], "type", row[3]), Collectors.toList())));
        Set<Long> userIds = new HashSet<>();
        attempts.forEach(h -> userIds.add(h.getExecutedBy()));
        userIds.add(i.getAssigneeId());
        Map<Long, Dto.UserRef> refs = access.userRefs(userIds);

        Map<String, Object> caseView = new LinkedHashMap<>();
        caseView.put("id", c.getId());
        caseView.put("key", CaseController.key(p, c));
        caseView.put("title", snap.map(TestCaseVersion::getTitle).orElse(c.getTitle()));
        caseView.put("preconditions", snap.map(TestCaseVersion::getPreconditions).orElse(c.getPreconditions()));
        caseView.put("steps", snap.map(TestCaseVersion::getSteps).orElse(c.getSteps()));
        caseView.put("priority", snap.map(TestCaseVersion::getPriority).orElse(c.getPriority()));
        caseView.put("type", snap.map(TestCaseVersion::getType).orElse(c.getType()));
        caseView.put("customFields", CaseController.shownFields(p,
                snap.map(TestCaseVersion::getCustomFields).orElse(c.getCustomFields())));
        caseView.put("tags", CaseController.tagNames(c));
        caseView.put("moduleName", c.getModuleId() == null ? NO_MODULE
                : modules.findById(c.getModuleId()).map(TestModule::getName).orElse(null));
        caseView.put("version", i.getCaseVersion());
        caseView.put("currentVersion", c.getVersion());

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", i.getId());
        out.put("runId", r.getId());
        out.put("runName", r.getName());
        out.put("runStatus", r.getStatus());
        out.put("projectId", p.getId());
        out.put("assignee", refs.get(i.getAssigneeId()));
        out.put("result", i.getResult());
        out.put("comment", i.getComment());
        out.put("bugLink", i.getBugLink());
        out.put("os", i.getOs());
        out.put("browser", i.getBrowser());
        out.put("case", caseView);
        out.put("history", attempts.stream().map(h -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", h.getId());
            m.put("result", h.getResult());
            m.put("comment", h.getComment());
            m.put("bugLink", h.getBugLink());
            m.put("videoLink", h.getVideoLink());
            m.put("os", h.getOs());
            m.put("browser", h.getBrowser());
            m.put("executedBy", refs.get(h.getExecutedBy()));
            m.put("executedAt", h.getExecutedAt());
            m.put("attachments", shots.getOrDefault(h.getId(), List.of()));
            return m;
        }).toList());
        return out;
    }
}
