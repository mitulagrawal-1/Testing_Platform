package com.portal.backend.api;

import com.portal.backend.auth.AppUser;
import com.portal.backend.auth.AuthInterceptor;
import com.portal.backend.domain.*;
import com.portal.backend.domain.Enums.CaseStatus;
import com.portal.backend.domain.Enums.Priority;
import com.portal.backend.domain.Enums.Result;
import com.portal.backend.domain.Enums.RunStatus;
import com.portal.backend.domain.Repos.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api")
@Transactional
public class CaseController {

    private final Access access;
    private final ProjectRepo projects;
    private final ModuleRepo modules;
    private final TestCaseRepo cases;
    private final TestCaseVersionRepo versions;
    private final TagRepo tags;
    private final TestRunItemRepo runItems;
    private final TestRunRepo runs;

    public CaseController(Access access, ProjectRepo projects, ModuleRepo modules, TestCaseRepo cases,
                          TestCaseVersionRepo versions, TagRepo tags, TestRunItemRepo runItems, TestRunRepo runs) {
        this.runs = runs;
        this.access = access;
        this.projects = projects;
        this.modules = modules;
        this.cases = cases;
        this.versions = versions;
        this.tags = tags;
        this.runItems = runItems;
    }

    public record CaseBody(
            @NotNull Long moduleId,
            @NotBlank @Size(max = 250) String title,
            @Size(max = 10000) String preconditions,
            @Size(max = 100) List<Step> steps,
            Priority priority,
            @Size(max = 40) String type,
            @Size(max = 30) List<String> tags) {}

    public record BulkBody(
            @NotEmpty List<Long> caseIds,
            List<String> addTags,
            List<String> removeTags,
            Priority priority,
            Long moduleId,
            CaseStatus status) {}

    // ---- read ----

    @GetMapping("/projects/{pid}/cases")
    @Transactional(readOnly = true)
    public List<Dto.CaseSummary> list(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long pid,
                                      @RequestParam(required = false) Long moduleId,
                                      @RequestParam(defaultValue = "true") boolean includeSub,
                                      @RequestParam(required = false) String tag,
                                      @RequestParam(required = false) String q,
                                      @RequestParam(defaultValue = "ACTIVE") String status) {
        Project p = access.project(me, pid);
        List<TestModule> mods = modules.findByProjectIdOrderByNameAsc(pid);
        Set<Long> moduleIds = moduleId == null ? null
                : includeSub ? ModuleController.subtree(List.of(moduleId), mods) : Set.of(moduleId);
        String tagName = tag == null ? null : normalizeTag(tag);
        String query = q == null ? null : q.trim().toLowerCase();
        Map<Long, String> modNames = mods.stream().collect(Collectors.toMap(TestModule::getId, TestModule::getName));

        return cases.findByProjectIdOrderByNumberAsc(pid).stream()
                .filter(c -> status.equals("ALL") || c.getStatus().name().equals(status))
                .filter(c -> moduleIds == null || moduleIds.contains(c.getModuleId()))
                .filter(c -> tagName == null || c.getTags().stream().anyMatch(t -> t.getName().equals(tagName)))
                .filter(c -> query == null || query.isEmpty()
                        || c.getTitle().toLowerCase().contains(query)
                        || key(p, c).toLowerCase().contains(query))
                .map(c -> summary(p, c, modNames))
                .toList();
    }

    @GetMapping("/cases/{id}")
    @Transactional(readOnly = true)
    public Dto.CaseDetail get(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id) {
        return detail(access.testCase(me, id));
    }

    @GetMapping("/projects/{pid}/tags")
    @Transactional(readOnly = true)
    public List<Dto.TagView> tags(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long pid) {
        access.project(me, pid);
        Map<Long, Long> counts = new HashMap<>();
        cases.findByProjectIdOrderByNumberAsc(pid).stream()
                .filter(c -> c.getStatus() == CaseStatus.ACTIVE)
                .forEach(c -> c.getTags().forEach(t -> counts.merge(t.getId(), 1L, Long::sum)));
        return tags.findByProjectIdOrderByNameAsc(pid).stream()
                .map(t -> new Dto.TagView(t.getId(), t.getName(), counts.getOrDefault(t.getId(), 0L)))
                .toList();
    }

    // ---- write ----

    @PostMapping("/projects/{pid}/cases")
    @ResponseStatus(HttpStatus.CREATED)
    public Dto.CaseDetail create(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long pid,
                                 @Valid @RequestBody CaseBody body) {
        Project p = access.writableProject(me, pid);
        checkModule(pid, body.moduleId());
        TestCase c = new TestCase(pid, body.moduleId(), access.lockCounters(p).nextCaseNumber(), me.getId());
        applyContent(c, body);
        setTags(c, body.tags());
        c = cases.save(c);
        versions.save(new TestCaseVersion(c, me.getId()));
        return detail(c);
    }

    /** Content changes (title, preconditions, steps, priority, type) save a new version; tags and module don't. */
    @PutMapping("/cases/{id}")
    public Dto.CaseDetail update(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                                 @Valid @RequestBody CaseBody body) {
        TestCase c = access.testCase(me, id);
        access.writableProject(me, c.getProjectId());
        if (c.getStatus() == CaseStatus.ARCHIVED) throw Access.conflict("This case is archived. Restore it to edit it");
        checkModule(c.getProjectId(), body.moduleId());
        String before = fingerprint(c);
        applyContent(c, body);
        c.setModuleId(body.moduleId());
        setTags(c, body.tags());
        bumpIfChanged(c, before, me);
        c.touch();
        return detail(c);
    }

    @PostMapping("/cases/{id}/archive")
    public Dto.CaseDetail archive(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id) {
        TestCase c = access.testCase(me, id);
        access.writableProject(me, c.getProjectId());
        if (!access.isManager(me, c.getProjectId())) throw Access.forbidden("Only a Test Manager can archive or restore test cases");
        c.setStatus(CaseStatus.ARCHIVED);
        c.touch();
        dropFromOpenRuns(List.of(c.getId()));
        return detail(c);
    }

    @PostMapping("/cases/{id}/restore")
    public Dto.CaseDetail restore(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id) {
        TestCase c = access.testCase(me, id);
        access.writableProject(me, c.getProjectId());
        if (!access.isManager(me, c.getProjectId())) throw Access.forbidden("Only a Test Manager can archive or restore test cases");
        c.setStatus(CaseStatus.ACTIVE);
        c.touch();
        return detail(c);
    }

    /** Managers only. A case that any run points to can't be deleted, because that would erase run history. */
    @DeleteMapping("/cases/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id) {
        TestCase c = access.testCase(me, id);
        access.writableProject(me, c.getProjectId());
        if (!access.isManager(me, c.getProjectId())) throw Access.forbidden("Only a Test Manager can delete test cases. Archive it instead");
        if (runItems.existsByTestCaseId(id)) throw Access.conflict("This case is used in runs. Archive it instead, so run history stays intact");
        versions.deleteByTestCaseId(id);
        cases.delete(c);
    }

    @PostMapping("/projects/{pid}/cases/bulk")
    public Map<String, Object> bulk(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long pid,
                                    @Valid @RequestBody BulkBody body) {
        access.writableProject(me, pid);
        if (body.status() != null && !access.isManager(me, pid)) throw Access.forbidden("Only a Test Manager can archive or restore test cases");
        if (body.moduleId() != null) checkModule(pid, body.moduleId());
        Set<String> remove = normalizeTags(body.removeTags());
        Set<Long> wanted = body.caseIds().stream().filter(Objects::nonNull).collect(Collectors.toSet());
        if (wanted.size() > 2000) throw Access.bad("Edit at most 2000 cases at a time");
        List<TestCase> list = cases.findAllById(wanted);
        if (list.size() != wanted.size()) throw Access.notFound("Test case");
        for (TestCase c : list) {
            if (!c.getProjectId().equals(pid)) throw Access.bad("All cases must be in this project");
            boolean archived = c.getStatus() == CaseStatus.ARCHIVED && body.status() != CaseStatus.ACTIVE;
            if (archived && (body.addTags() != null || !remove.isEmpty() || body.priority() != null || body.moduleId() != null)) {
                throw Access.conflict(key(access.project(me, pid), c) + " is archived. Restore it before editing");
            }
            String before = fingerprint(c);
            if (body.addTags() != null) addTags(c, body.addTags());
            if (!remove.isEmpty()) c.getTags().removeIf(t -> remove.contains(t.getName()));
            if (body.priority() != null) c.setPriority(body.priority());
            if (body.moduleId() != null) c.setModuleId(body.moduleId());
            if (body.status() != null) c.setStatus(body.status());
            bumpIfChanged(c, before, me);
            c.touch();
        }
        if (body.status() == CaseStatus.ARCHIVED) dropFromOpenRuns(list.stream().map(TestCase::getId).toList());
        return Map.of("updated", list.size());
    }

    // ---- helpers ----

    /** Archived cases leave open runs if nobody has tested them there yet (results already recorded stay). */
    private void dropFromOpenRuns(List<Long> caseIds) {
        Set<Long> ids = new HashSet<>(caseIds);
        for (TestRunItem i : runItems.findByTestCaseIdIn(ids)) {
            if (i.getExecutedAt() != null || i.getResult() != Result.UNTESTED) continue;
            if (runs.findById(i.getRunId()).map(r -> r.getStatus() != RunStatus.COMPLETED).orElse(false)) runItems.delete(i);
        }
    }

    private void applyContent(TestCase c, CaseBody body) {
        c.setTitle(body.title().trim());
        c.setPreconditions(Access.clean(body.preconditions()));
        List<Step> steps = body.steps() == null ? List.of() : body.steps().stream()
                .map(s -> new Step(Objects.requireNonNullElse(Access.clean(s.action()), ""),
                        Objects.requireNonNullElse(Access.clean(s.expected()), "")))
                .filter(s -> !s.action().isEmpty() || !s.expected().isEmpty())
                .toList();
        c.setSteps(new ArrayList<>(steps));
        c.setPriority(body.priority() == null ? Priority.MEDIUM : body.priority());
        c.setType(Access.clean(body.type()));
    }

    private void bumpIfChanged(TestCase c, String before, AppUser me) {
        if (!before.equals(fingerprint(c))) {
            c.setVersion(c.getVersion() + 1);
            versions.save(new TestCaseVersion(c, me.getId()));
        }
    }

    private static String fingerprint(TestCase c) {
        return String.join("\u0001", String.valueOf(c.getTitle()), String.valueOf(c.getPreconditions()),
                String.valueOf(c.getSteps()), String.valueOf(c.getPriority()), String.valueOf(c.getType()));
    }

    private void checkModule(Long pid, Long moduleId) {
        TestModule m = modules.findById(moduleId).orElseThrow(() -> Access.notFound("Module"));
        if (!m.getProjectId().equals(pid)) throw Access.bad("Module is not in this project");
    }

    private void setTags(TestCase c, List<String> names) {
        c.getTags().clear();
        if (names != null) addTags(c, names);
    }

    private void addTags(TestCase c, List<String> names) {
        Set<String> have = c.getTags().stream().map(Tag::getName).collect(Collectors.toSet());
        for (String n : normalizeTags(names)) {
            if (have.add(n)) {
                c.getTags().add(tags.findByProjectIdAndName(c.getProjectId(), n)
                        .orElseGet(() -> tags.save(new Tag(c.getProjectId(), n))));
            }
        }
    }

    static String normalizeTag(String t) {
        return t.trim().toLowerCase().replaceAll("\\s+", "-");
    }

    static Set<String> normalizeTags(Collection<String> names) {
        if (names == null) return Set.of();
        Set<String> out = new LinkedHashSet<>();
        for (String n : names) {
            if (n == null) continue;
            String t = normalizeTag(n);
            if (t.isEmpty()) continue;
            if (t.length() > 40) throw Access.bad("Tags can be at most 40 characters");
            out.add(t);
        }
        return out;
    }

    static String key(Project p, TestCase c) {
        return p.getKey() + "-" + c.getNumber();
    }

    static List<String> tagNames(TestCase c) {
        return c.getTags().stream().map(Tag::getName).sorted().toList();
    }

    static Dto.CaseSummary summary(Project p, TestCase c, Map<Long, String> modNames) {
        return new Dto.CaseSummary(c.getId(), key(p, c), c.getNumber(), c.getModuleId(), modNames.get(c.getModuleId()),
                c.getTitle(), c.getPriority(), c.getType(), c.getStatus(), c.getVersion(), tagNames(c), c.getUpdatedAt());
    }

    private Dto.CaseDetail detail(TestCase c) {
        Project p = projects.findById(c.getProjectId()).orElseThrow();
        String moduleName = modules.findById(c.getModuleId()).map(TestModule::getName).orElse(null);
        return new Dto.CaseDetail(c.getId(), key(p, c), c.getNumber(), c.getModuleId(), moduleName, c.getTitle(),
                c.getPreconditions(), c.getSteps(), c.getPriority(), c.getType(), c.getStatus(), c.getVersion(),
                tagNames(c), access.userRef(c.getCreatedBy()), c.getCreatedAt(), c.getUpdatedAt(),
                runItems.existsByTestCaseId(c.getId()));
    }
}
