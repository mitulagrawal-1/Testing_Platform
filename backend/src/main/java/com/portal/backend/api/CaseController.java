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

import java.time.Instant;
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
    private final TestRunItemHistoryRepo results;
    private final CaseChangeRepo changes;

    public CaseController(Access access, ProjectRepo projects, ModuleRepo modules, TestCaseRepo cases,
                          TestCaseVersionRepo versions, TagRepo tags, TestRunItemRepo runItems, TestRunRepo runs,
                          TestRunItemHistoryRepo results, CaseChangeRepo changes) {
        this.changes = changes;
        this.results = results;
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
            Long moduleId,
            @NotBlank @Size(max = 250) String title,
            @Size(max = 10000) String preconditions,
            @Size(max = 100) List<Step> steps,
            Priority priority,
            @Size(max = 40) String type,
            @Size(max = 30) List<String> tags,
            Map<String, String> customFields) {}

    public record BulkBody(
            @NotEmpty List<Long> caseIds,
            List<String> addTags,
            List<String> removeTags,
            Priority priority,
            Long moduleId,
            CaseStatus status) {}

    /** One CSV row; module is a path like "Checkout / Payment", created if missing; empty means no module. */
    public record ImportRow(
            @Size(max = 500) String module,
            @NotBlank @Size(max = 250) String title,
            @Size(max = 10000) String preconditions,
            @Size(max = 100) List<Step> steps,
            Priority priority,
            @Size(max = 40) String type,
            @Size(max = 30) List<String> tags,
            Map<String, String> customFields) {}

    public record ImportBody(@NotNull @Size(min = 1, max = 2000) List<@Valid ImportRow> rows) {}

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
                : includeSub ? ModuleController.subtree(List.of(moduleId), mods) : Collections.singleton(moduleId); // unlike Set.of(), allows contains(null)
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

    public record VersionView(int version, String title, String preconditions, List<Step> steps, Priority priority,
                              String type, Map<String, String> customFields, Dto.UserRef editedBy, Instant editedAt) {}

    public record ResultView(Result result, String comment, String bugLink, String videoLink, String os, String browser, Dto.UserRef executedBy, Instant executedAt,
                             Long runId, String runName, String build, Long itemId) {}

    public record ChangeView(String note, Dto.UserRef editedBy, Instant editedAt) {}

    public record CaseHistory(List<VersionView> versions, List<ChangeView> changes, List<ResultView> results) {}

    /** Every saved version of the case, its module and tag changes, and every result recorded for it in any run. Newest first. */
    @GetMapping("/cases/{id}/history")
    @Transactional(readOnly = true)
    public CaseHistory history(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id) {
        Project p = access.project(me, access.testCase(me, id).getProjectId());
        List<TestCaseVersion> saved = versions.findByTestCaseIdOrderByVersionDesc(id);
        List<CaseChange> moves = changes.findByTestCaseIdOrderByCreatedAtDesc(id);
        Map<Long, TestRunItem> itemById = runItems.findByTestCaseIdIn(List.of(id)).stream()
                .collect(Collectors.toMap(TestRunItem::getId, i -> i));
        List<TestRunItemHistory> attempts = results.findByItemIdInOrderByExecutedAtDesc(itemById.keySet());
        Map<Long, TestRun> runById = runs.findByIdIn(itemById.values().stream().map(TestRunItem::getRunId).toList()).stream()
                .collect(Collectors.toMap(TestRun::getId, r -> r));
        Set<Long> userIds = new HashSet<>();
        saved.forEach(v -> userIds.add(v.getCreatedBy()));
        moves.forEach(m -> userIds.add(m.getUserId()));
        attempts.forEach(h -> userIds.add(h.getExecutedBy()));
        Map<Long, Dto.UserRef> refs = access.userRefs(userIds);

        return new CaseHistory(
                saved.stream().map(v -> new VersionView(v.getVersion(), v.getTitle(), v.getPreconditions(), v.getSteps(),
                        v.getPriority(), v.getType(), shownFields(p, v.getCustomFields()), refs.get(v.getCreatedBy()), v.getCreatedAt())).toList(),
                moves.stream().map(m -> new ChangeView(m.getNote(), refs.get(m.getUserId()), m.getCreatedAt())).toList(),
                attempts.stream().map(h -> {
                    TestRun r = runById.get(itemById.get(h.getItemId()).getRunId());
                    return new ResultView(h.getResult(), h.getComment(), h.getBugLink(), h.getVideoLink(), h.getOs(), h.getBrowser(), refs.get(h.getExecutedBy()),
                            h.getExecutedAt(), r.getId(), r.getName(), r.getBuild(), h.getItemId());
                }).toList());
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
        applyContent(p, c, body);
        setTags(c, body.tags());
        c = cases.save(c);
        versions.save(new TestCaseVersion(c, me.getId()));
        return detail(c);
    }

    /** Creates many cases at once from a CSV file. All-or-nothing: any bad row rejects the whole file. */
    @PostMapping("/projects/{pid}/cases/import")
    public Map<String, Object> importCases(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long pid,
                                           @Valid @RequestBody ImportBody body) {
        Project p = access.lockCounters(access.writableProject(me, pid));
        List<TestModule> mods = new ArrayList<>(modules.findByProjectIdOrderByNameAsc(pid));
        int before = mods.size();
        for (ImportRow row : body.rows()) {
            Long moduleId = modulePath(pid, row.module(), mods);
            CaseBody cb = new CaseBody(moduleId, row.title(), row.preconditions(), row.steps(), row.priority(), row.type(), row.tags(), row.customFields());
            TestCase c = new TestCase(pid, moduleId, p.nextCaseNumber(), me.getId());
            applyContent(p, c, cb);
            setTags(c, cb.tags());
            c = cases.save(c);
            versions.save(new TestCaseVersion(c, me.getId()));
        }
        return Map.of("created", body.rows().size(), "modulesCreated", mods.size() - before);
    }

    /** Finds "A / B / C" by name (any case), creating the missing levels. Null when the path is empty. */
    private Long modulePath(Long pid, String path, List<TestModule> mods) {
        if (path == null) return null;
        List<String> parts = Arrays.stream(path.split("/")).map(String::trim).filter(s -> !s.isEmpty()).toList();
        if (parts.size() > ModuleController.MAX_DEPTH) throw Access.bad("Module \"" + path + "\" is deeper than " + ModuleController.MAX_DEPTH + " levels");
        Long parent = null;
        for (String name : parts) {
            if (name.length() > 120) throw Access.bad("Module names can be at most 120 characters");
            Long par = parent;
            TestModule m = mods.stream()
                    .filter(x -> Objects.equals(x.getParentId(), par) && x.getName().equalsIgnoreCase(name))
                    .findFirst()
                    .orElseGet(() -> {
                        TestModule created = modules.save(new TestModule(pid, par, name, null));
                        mods.add(created);
                        return created;
                    });
            parent = m.getId();
        }
        return parent;
    }

    /** Content changes (title, preconditions, steps, priority, type, custom fields) save a new version; tags and module are logged as changes instead. */
    @PutMapping("/cases/{id}")
    public Dto.CaseDetail update(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                                 @Valid @RequestBody CaseBody body) {
        TestCase c = access.testCase(me, id);
        Project p = access.writableProject(me, c.getProjectId());
        if (c.getStatus() == CaseStatus.ARCHIVED) throw Access.conflict("This case is archived. Restore it to edit it");
        checkModule(c.getProjectId(), body.moduleId());
        String before = fingerprint(c);
        Long oldModule = c.getModuleId();
        List<String> oldTags = tagNames(c);
        applyContent(p, c, body);
        c.setModuleId(body.moduleId());
        setTags(c, body.tags());
        bumpIfChanged(c, before, me);
        logMoves(c, oldModule, oldTags, me);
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
        changes.deleteByTestCaseId(id);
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
            Long oldModule = c.getModuleId();
            List<String> oldTags = tagNames(c);
            if (body.addTags() != null) addTags(c, body.addTags());
            if (!remove.isEmpty()) c.getTags().removeIf(t -> remove.contains(t.getName()));
            if (body.priority() != null) c.setPriority(body.priority());
            if (body.moduleId() != null) c.setModuleId(body.moduleId());
            if (body.status() != null) c.setStatus(body.status());
            bumpIfChanged(c, before, me);
            logMoves(c, oldModule, oldTags, me);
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

    private void applyContent(Project p, TestCase c, CaseBody body) {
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
        if (body.customFields() != null) applyCustomFields(p, c, body.customFields());
    }

    /** Sets every field the project has now; values of fields removed from the project are left alone. */
    private static void applyCustomFields(Project p, TestCase c, Map<String, String> given) {
        given.forEach((name, value) -> {
            if (Access.clean(value) == null) return;
            if (!p.getCustomFields().contains(name)) throw Access.bad("This project has no custom field \"" + name + "\". Reload the page and try again");
            if (value.length() > 2000) throw Access.bad(name + " can be at most 2000 characters");
        });
        Map<String, String> next = new TreeMap<>(c.getCustomFields());
        for (String name : p.getCustomFields()) {
            String value = Access.clean(given.get(name));
            if (value == null) next.remove(name);
            else next.put(name, value);
        }
        c.setCustomFields(next);
    }

    /** The filled-in values of the project's current fields, in the project's order. */
    static Map<String, String> shownFields(Project p, Map<String, String> values) {
        Map<String, String> out = new LinkedHashMap<>();
        for (String name : p.getCustomFields()) if (values.containsKey(name)) out.put(name, values.get(name));
        return out;
    }

    private void bumpIfChanged(TestCase c, String before, AppUser me) {
        if (!before.equals(fingerprint(c))) {
            c.setVersion(c.getVersion() + 1);
            versions.save(new TestCaseVersion(c, me.getId()));
        }
    }

    /** Logs what changed in the case's module and tags, if anything. */
    private void logMoves(TestCase c, Long oldModule, List<String> oldTags, AppUser me) {
        List<String> notes = new ArrayList<>();
        if (!Objects.equals(oldModule, c.getModuleId())) {
            notes.add("Module: " + moduleName(oldModule) + " → " + moduleName(c.getModuleId()));
        }
        List<String> now = tagNames(c);
        List<String> added = now.stream().filter(t -> !oldTags.contains(t)).toList();
        List<String> removed = oldTags.stream().filter(t -> !now.contains(t)).toList();
        if (!added.isEmpty()) notes.add("Added tags: " + String.join(", ", added));
        if (!removed.isEmpty()) notes.add("Removed tags: " + String.join(", ", removed));
        if (!notes.isEmpty()) changes.save(new CaseChange(c.getId(), me.getId(), String.join("\n", notes)));
    }

    private String moduleName(Long id) {
        return id == null ? "No module" : modules.findById(id).map(TestModule::getName).orElse("?");
    }

    private static String fingerprint(TestCase c) {
        return String.join("\u0001", String.valueOf(c.getTitle()), String.valueOf(c.getPreconditions()),
                String.valueOf(c.getSteps()), String.valueOf(c.getPriority()), String.valueOf(c.getType()),
                new TreeMap<>(c.getCustomFields()).toString()); // sorted: jsonb does not keep key order
    }

    private void checkModule(Long pid, Long moduleId) {
        if (moduleId == null) return;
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
        String moduleName = c.getModuleId() == null ? null : modules.findById(c.getModuleId()).map(TestModule::getName).orElse(null);
        return new Dto.CaseDetail(c.getId(), key(p, c), c.getNumber(), c.getModuleId(), moduleName, c.getTitle(),
                c.getPreconditions(), c.getSteps(), c.getPriority(), c.getType(), c.getStatus(), c.getVersion(),
                tagNames(c), access.userRef(c.getCreatedBy()), c.getCreatedAt(), c.getUpdatedAt(),
                runItems.existsByTestCaseId(c.getId()), shownFields(p, c.getCustomFields()));
    }
}
