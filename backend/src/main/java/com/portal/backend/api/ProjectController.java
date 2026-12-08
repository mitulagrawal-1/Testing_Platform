package com.portal.backend.api;

import com.portal.backend.auth.AppUser;
import com.portal.backend.auth.AppUserRepository;
import com.portal.backend.auth.AuthInterceptor;
import com.portal.backend.auth.RequireRole;
import com.portal.backend.auth.Role;
import com.portal.backend.domain.Enums.CaseStatus;
import com.portal.backend.domain.Enums.Result;
import com.portal.backend.domain.Enums.RunStatus;
import com.portal.backend.domain.Project;
import com.portal.backend.domain.ProjectMember;
import com.portal.backend.domain.Repos.*;
import com.portal.backend.domain.TestRun;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/projects")
@Transactional
public class ProjectController {

    private final Access access;
    private final ProjectRepo projects;
    private final ProjectMemberRepo members;
    private final ModuleRepo modules;
    private final TestCaseRepo cases;
    private final TestRunRepo runs;
    private final TestRunItemRepo items;
    private final AppUserRepository users;

    public ProjectController(Access access, ProjectRepo projects, ProjectMemberRepo members, ModuleRepo modules,
                             TestCaseRepo cases, TestRunRepo runs, TestRunItemRepo items, AppUserRepository users) {
        this.access = access;
        this.projects = projects;
        this.members = members;
        this.modules = modules;
        this.cases = cases;
        this.runs = runs;
        this.items = items;
        this.users = users;
    }

    public record CreateProject(
            @NotBlank @Pattern(regexp = "[A-Za-z][A-Za-z0-9]{1,9}", message = "must be 2-10 letters or digits, starting with a letter") String key,
            @NotBlank @Size(max = 120) String name,
            @Size(max = 5000) String description) {}

    public record UpdateProject(@Size(max = 120) String name, @Size(max = 5000) String description, Boolean archived) {}

    public record AddMember(@NotNull Long userId, @NotNull Role role) {}

    public record ChangeRole(@NotNull Role role) {}

    @GetMapping
    @Transactional(readOnly = true)
    public List<Dto.ProjectSummary> list(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me) {
        return summaries(me, access.visibleProjects(me));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @RequireRole(Role.TEST_MANAGER)
    public Dto.ProjectSummary create(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me,
                                     @Valid @RequestBody CreateProject body) {
        String key = body.key().trim().toUpperCase();
        if (projects.existsByKeyIgnoreCase(key)) throw Access.conflict("Project key " + key + " is already used");
        Project p = projects.save(new Project(key, body.name().trim(), Access.clean(body.description()), me.getId()));
        members.save(new ProjectMember(p.getId(), me.getId(), Role.TEST_MANAGER));
        return summary(me, p);
    }

    @GetMapping("/{id}")
    @Transactional(readOnly = true)
    public Dto.ProjectSummary get(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id) {
        return summary(me, access.project(me, id));
    }

    @PutMapping("/{id}")
    public Dto.ProjectSummary update(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                                     @Valid @RequestBody UpdateProject body) {
        Project p = access.managedProject(me, id);
        if (body.name() != null) p.setName(Access.required(body.name(), "Name"));
        if (body.description() != null) p.setDescription(Access.clean(body.description()));
        if (body.archived() != null) p.setArchived(body.archived());
        return summary(me, p);
    }

    // ---- members ----

    @GetMapping("/{id}/members")
    @Transactional(readOnly = true)
    public List<Dto.Member> members(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id) {
        access.project(me, id);
        return memberViews(id);
    }

    /** Everyone who could be added to this project; for the project's Test Managers. */
    @GetMapping("/{id}/candidates")
    @Transactional(readOnly = true)
    public List<com.portal.backend.auth.UserView> candidates(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id) {
        access.managedProject(me, id);
        return users.findAllByOrderByCreatedAtDesc().stream().map(com.portal.backend.auth.UserView::of).toList();
    }

    @PostMapping("/{id}/members")
    @ResponseStatus(HttpStatus.CREATED)
    public List<Dto.Member> addMember(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                                      @Valid @RequestBody AddMember body) {
        access.managedProject(me, id);
        users.findById(body.userId()).orElseThrow(() -> Access.notFound("User"));
        var existing = members.findByProjectIdAndUserId(id, body.userId());
        if (existing.isPresent()) existing.get().setRole(body.role());
        else members.save(new ProjectMember(id, body.userId(), body.role()));
        return memberViews(id);
    }

    @PutMapping("/{id}/members/{userId}")
    public List<Dto.Member> changeRole(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                                       @PathVariable Long userId, @Valid @RequestBody ChangeRole body) {
        access.managedProject(me, id);
        members.findByProjectIdAndUserId(id, userId).orElseThrow(() -> Access.notFound("Member")).setRole(body.role());
        return memberViews(id);
    }

    @DeleteMapping("/{id}/members/{userId}")
    public List<Dto.Member> removeMember(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                                         @PathVariable Long userId) {
        access.managedProject(me, id);
        members.findByProjectIdAndUserId(id, userId).ifPresent(members::delete);
        return memberViews(id);
    }

    private List<Dto.Member> memberViews(Long projectId) {
        var list = members.findByProjectId(projectId);
        Map<Long, AppUser> byId = users.findAllById(list.stream().map(ProjectMember::getUserId).toList()).stream()
                .collect(Collectors.toMap(AppUser::getId, u -> u));
        return list.stream()
                .filter(m -> byId.containsKey(m.getUserId()))
                .map(m -> {
                    AppUser u = byId.get(m.getUserId());
                    return new Dto.Member(u.getId(), u.getName(), u.getEmail(), m.getRole(), u.getRole());
                })
                .sorted(Comparator.comparing(Dto.Member::name, String.CASE_INSENSITIVE_ORDER))
                .toList();
    }

    Dto.ProjectSummary summary(AppUser me, Project p) {
        return summaries(me, List.of(p)).get(0);
    }

    /** Builds every project card with a fixed handful of queries, however many projects there are. */
    List<Dto.ProjectSummary> summaries(AppUser me, List<Project> list) {
        if (list.isEmpty()) return List.of();
        List<Long> pids = list.stream().map(Project::getId).toList();

        Map<Long, Role> myRoles = new HashMap<>();
        if (me.getRole() != Role.TEST_MANAGER) {
            members.findByUserId(me.getId()).forEach(m -> myRoles.put(m.getProjectId(), m.getRole()));
        }
        Map<Long, Long> moduleCounts = toCounts(modules.countPerProject(pids));
        Map<Long, Long> caseCounts = toCounts(cases.countPerProject(pids, CaseStatus.ACTIVE));

        List<TestRun> activeRuns = runs.findByProjectIdIn(pids).stream()
                .filter(r -> r.getStatus() != RunStatus.COMPLETED).toList();
        Map<Long, Long> activeByProject = activeRuns.stream()
                .collect(Collectors.groupingBy(TestRun::getProjectId, Collectors.counting()));
        Map<Long, Long> runProject = activeRuns.stream().collect(Collectors.toMap(TestRun::getId, TestRun::getProjectId));
        Map<Long, Long> myOpenByProject = runProject.isEmpty() ? Map.of() : items.findByRunIdIn(runProject.keySet()).stream()
                .filter(i -> me.getId().equals(i.getAssigneeId()))
                .filter(i -> i.getResult() == Result.UNTESTED || i.getResult() == Result.RETEST)
                .collect(Collectors.groupingBy(i -> runProject.get(i.getRunId()), Collectors.counting()));

        return list.stream().map(p -> new Dto.ProjectSummary(p.getId(), p.getKey(), p.getName(), p.getDescription(), p.isArchived(),
                me.getRole() == Role.TEST_MANAGER ? Role.TEST_MANAGER : myRoles.get(p.getId()),
                moduleCounts.getOrDefault(p.getId(), 0L), caseCounts.getOrDefault(p.getId(), 0L),
                activeByProject.getOrDefault(p.getId(), 0L), myOpenByProject.getOrDefault(p.getId(), 0L))).toList();
    }

    private static Map<Long, Long> toCounts(List<Object[]> rows) {
        Map<Long, Long> out = new HashMap<>();
        for (Object[] r : rows) out.put((Long) r[0], ((Number) r[1]).longValue());
        return out;
    }
}
