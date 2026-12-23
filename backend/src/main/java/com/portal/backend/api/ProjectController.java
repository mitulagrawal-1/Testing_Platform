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
    private final org.springframework.security.crypto.password.PasswordEncoder encoder;
    private final TestRunMemberRepo team;

    public ProjectController(Access access, ProjectRepo projects, ProjectMemberRepo members, ModuleRepo modules,
                             TestCaseRepo cases, TestRunRepo runs, TestRunItemRepo items, AppUserRepository users,
                             org.springframework.security.crypto.password.PasswordEncoder encoder, TestRunMemberRepo team) {
        this.team = team;
        this.encoder = encoder;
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

    public record UpdateProject(@Size(max = 120) String name, @Size(max = 5000) String description, Boolean archived,
                                @Size(max = 20, message = "can hold at most 20 names") List<String> customFields) {}

    public record AddMember(@NotNull Long userId, @NotNull Role role) {}

    public record ChangeRole(@NotNull Role role) {}

    @GetMapping
    @Transactional(readOnly = true)
    public List<Dto.ProjectSummary> list(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me) {
        return summaries(me, access.visibleProjects(me));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @RequireRole({Role.SUPER_ADMIN, Role.TEST_MANAGER})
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
        // Anyone on the project may change its custom fields; everything else here is for managers.
        boolean onlyFields = body.customFields() != null && body.name() == null && body.description() == null && body.archived() == null;
        Project p = onlyFields ? access.writableProject(me, id) : access.managedProject(me, id);
        if (body.name() != null) p.setName(Access.required(body.name(), "Name"));
        if (body.description() != null) p.setDescription(Access.clean(body.description()));
        if (body.customFields() != null) p.setCustomFields(fieldNames(body.customFields()));
        if (body.archived() != null) p.setArchived(body.archived());
        return summary(me, p);
    }

    /** Columns of the case import that already mean something. */
    private static final Set<String> BUILT_IN = Set.of("module", "title", "preconditions", "steps", "expected", "priority", "type", "tags");

    /** Trims and checks names. They double as CSV headers, so they must differ the way csv.js compares headers. */
    private static List<String> fieldNames(List<String> names) {
        Set<String> seen = new HashSet<>();
        List<String> out = new ArrayList<>();
        for (String n : names) {
            String name = Access.required(n, "Field name");
            if (name.length() > 60) throw Access.bad("Field names can be at most 60 characters");
            String key = name.toLowerCase(Locale.ROOT).replaceAll("[\\s_-]+", "");
            if (key.isEmpty()) throw Access.bad("Field names need a letter or digit");
            if (BUILT_IN.contains(key)) throw Access.bad(name + " is already a standard field");
            if (!seen.add(key)) throw Access.bad("There is already a field called " + name);
            out.add(name);
        }
        return out;
    }

    // ---- members ----

    @GetMapping("/{id}/members")
    @Transactional(readOnly = true)
    public List<Dto.Member> members(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id) {
        access.project(me, id);
        return memberViews(id);
    }

    /**
     * People a project's Test Manager may add: a Super Admin sees everyone; a Test Manager sees the people
     * on their other projects (anyone else is added by email, see /members/invite).
     */
    @GetMapping("/{id}/candidates")
    @Transactional(readOnly = true)
    public List<com.portal.backend.auth.UserView> candidates(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id) {
        access.managedProject(me, id);
        List<AppUser> all = users.findAllByOrderByCreatedAtDesc();
        if (!Access.isAdmin(me)) {
            Set<Long> colleagues = colleagues(me);
            all = all.stream().filter(u -> colleagues.contains(u.getId())).toList();
        }
        return all.stream().filter(u -> u.isActive() && u.getRole() != Role.SUPER_ADMIN)
                .map(com.portal.backend.auth.UserView::of).toList();
    }

    public record Invite(@NotBlank @jakarta.validation.constraints.Email @Size(max = 200) String email,
                         @Size(max = 100) String name, @Size(max = 72) String password, @NotNull Role role) {}

    /**
     * Adds someone by email. If they have no account yet, one is created (name and an 8+ character
     * password are then required) with the project role as its account role.
     */
    @PostMapping("/{id}/members/invite")
    public List<Dto.Member> invite(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                                   @Valid @RequestBody Invite body) {
        Project p = access.writableProject(me, id);
        access.managedProject(me, id);
        Role role = Access.projectRole(body.role());
        String email = body.email().trim().toLowerCase();
        AppUser u = users.findByEmailIgnoreCase(email).orElse(null);
        if (u == null) {
            String name = Access.required(body.name(), "Name");
            if (body.password() == null || body.password().length() < 8) throw Access.bad("Give a temporary password of 8+ characters");
            // A project-level manager can't mint global Test Manager accounts: new accounts are testers globally.
            Role accountRole = role == Role.TEST_MANAGER && !Access.isAdmin(me) && me.getRole() != Role.TEST_MANAGER ? Role.TESTER : role;
            u = users.save(new AppUser(email, name, encoder.encode(body.password()), accountRole));
        }
        if (!u.isActive()) throw Access.conflict("That account is deactivated. Ask a Super Admin to reactivate it");
        if (members.findByProjectIdAndUserId(p.getId(), u.getId()).isEmpty()) {
            members.save(new ProjectMember(p.getId(), u.getId(), role));
        }
        return memberViews(p.getId());
    }

    /** Only a Super Admin can change another Super Admin's place in a project. */
    private void protectAdmin(AppUser me, Long userId) {
        if (Access.isAdmin(me)) return;
        users.findById(userId).filter(Access::isAdmin).ifPresent(u -> {
            throw Access.bad("Super Admins manage every project; their role here can't be changed");
        });
    }

    /** Everyone on any of my projects. */
    private Set<Long> colleagues(AppUser me) {
        Set<Long> out = new HashSet<>();
        for (ProjectMember mine : members.findByUserId(me.getId())) {
            members.findByProjectId(mine.getProjectId()).forEach(m -> out.add(m.getUserId()));
        }
        return out;
    }

    @PostMapping("/{id}/members")
    @ResponseStatus(HttpStatus.CREATED)
    public List<Dto.Member> addMember(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                                      @Valid @RequestBody AddMember body) {
        access.writableProject(me, id);
        access.managedProject(me, id);
        // Test Managers only see people from their own projects; anyone else is added by email.
        if (!Access.isAdmin(me) && !colleagues(me).contains(body.userId())) throw Access.notFound("User");
        if (users.findById(body.userId()).filter(AppUser::isActive).isEmpty()) throw Access.notFound("User");
        Role role = Access.projectRole(body.role());
        var existing = members.findByProjectIdAndUserId(id, body.userId());
        if (existing.isPresent()) existing.get().setRole(role);
        else members.save(new ProjectMember(id, body.userId(), role));
        return memberViews(id);
    }

    @PutMapping("/{id}/members/{userId}")
    public List<Dto.Member> changeRole(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                                       @PathVariable Long userId, @Valid @RequestBody ChangeRole body) {
        access.writableProject(me, id);
        access.managedProject(me, id);
        Role role = Access.projectRole(body.role());
        if (userId.equals(me.getId()) && !Access.isAdmin(me) && role != Role.TEST_MANAGER) throw Access.bad("You can't remove your own manager role");
        protectAdmin(me, userId);
        members.findByProjectIdAndUserId(id, userId).orElseThrow(() -> Access.notFound("Member")).setRole(role);
        return memberViews(id);
    }

    @DeleteMapping("/{id}/members/{userId}")
    public List<Dto.Member> removeMember(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                                         @PathVariable Long userId) {
        access.writableProject(me, id);
        access.managedProject(me, id);
        if (userId.equals(me.getId()) && !Access.isAdmin(me)) throw Access.bad("You can't remove yourself from the project");
        protectAdmin(me, userId);
        var membership = members.findByProjectIdAndUserId(id, userId).orElse(null);
        if (membership == null) return memberViews(id);
        members.delete(membership);
        // Don't leave their work stranded: take them off open runs and hand back their untested cases.
        List<Long> openRuns = runs.findByProjectIdOrderByCreatedAtDesc(id).stream()
                .filter(r -> r.getStatus() != RunStatus.COMPLETED).map(TestRun::getId).toList();
        if (!openRuns.isEmpty()) {
            team.deleteByRunIdInAndUserId(openRuns, userId);
            items.findByAssigneeIdAndRunIdIn(userId, openRuns).forEach(i -> i.setAssigneeId(null));
        }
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
                    return new Dto.Member(u.getId(), u.getName(), u.getEmail(), m.getRole(), u.getRole(), u.isActive());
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
        if (!Access.isAdmin(me)) {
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
                Access.isAdmin(me) ? Role.TEST_MANAGER : myRoles.get(p.getId()),
                moduleCounts.getOrDefault(p.getId(), 0L), caseCounts.getOrDefault(p.getId(), 0L),
                activeByProject.getOrDefault(p.getId(), 0L), myOpenByProject.getOrDefault(p.getId(), 0L),
                p.getCustomFields())).toList();
    }

    private static Map<Long, Long> toCounts(List<Object[]> rows) {
        Map<Long, Long> out = new HashMap<>();
        for (Object[] r : rows) out.put((Long) r[0], ((Number) r[1]).longValue());
        return out;
    }
}
