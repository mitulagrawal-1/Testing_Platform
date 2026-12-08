package com.portal.backend.api;

import com.portal.backend.auth.AppUser;
import com.portal.backend.auth.AppUserRepository;
import com.portal.backend.auth.Role;
import com.portal.backend.domain.Project;
import com.portal.backend.domain.Repos.*;
import com.portal.backend.domain.TestCase;
import com.portal.backend.domain.TestModule;
import com.portal.backend.domain.TestRun;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Who may do what inside a project.
 * A global Testing Manager acts as manager in every project. Anyone else needs a project membership,
 * and their role on that project decides what they can do.
 */
@Component
public class Access {

    @jakarta.persistence.PersistenceContext
    private jakarta.persistence.EntityManager em;

    /** Re-reads the project with a row lock, so two people taking the next case/defect number never get the same one. */
    public Project lockCounters(Project p) {
        em.refresh(p, jakarta.persistence.LockModeType.PESSIMISTIC_WRITE);
        return p;
    }

    private final ProjectRepo projects;
    private final ProjectMemberRepo members;
    private final ModuleRepo modules;
    private final TestCaseRepo cases;
    private final TestRunRepo runs;
    private final AppUserRepository users;

    public Access(ProjectRepo projects, ProjectMemberRepo members, ModuleRepo modules, TestCaseRepo cases,
                  TestRunRepo runs, AppUserRepository users) {
        this.projects = projects;
        this.members = members;
        this.modules = modules;
        this.cases = cases;
        this.runs = runs;
        this.users = users;
    }

    public static ResponseStatusException notFound(String what) {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, what + " not found");
    }

    public static ResponseStatusException bad(String msg) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, msg);
    }

    public static ResponseStatusException conflict(String msg) {
        return new ResponseStatusException(HttpStatus.CONFLICT, msg);
    }

    public static ResponseStatusException forbidden(String msg) {
        return new ResponseStatusException(HttpStatus.FORBIDDEN, msg);
    }

    /** The user's role in the project, or empty if they can't see it. */
    public Optional<Role> roleIn(AppUser u, Long projectId) {
        if (u.getRole() == Role.SUPER_ADMIN) return Optional.of(Role.TEST_MANAGER);
        // One request often checks the same project several times; ask the database once.
        var attrs = org.springframework.web.context.request.RequestContextHolder.getRequestAttributes();
        String key = "roleIn:" + u.getId() + ":" + projectId;
        if (attrs != null) {
            @SuppressWarnings("unchecked")
            Optional<Role> cached = (Optional<Role>) attrs.getAttribute(key, org.springframework.web.context.request.RequestAttributes.SCOPE_REQUEST);
            if (cached != null) return cached;
        }
        Optional<Role> role = members.findByProjectIdAndUserId(projectId, u.getId()).map(m -> m.getRole());
        if (attrs != null) attrs.setAttribute(key, role, org.springframework.web.context.request.RequestAttributes.SCOPE_REQUEST);
        return role;
    }

    public static boolean isAdmin(AppUser u) {
        return u.getRole() == Role.SUPER_ADMIN;
    }

    /** Project roles are Test Manager, Tester or Developer. */
    public static Role projectRole(Role r) {
        if (r == null || r == Role.SUPER_ADMIN) throw bad("A project role is Test Manager, Tester or Developer");
        return r;
    }

    public boolean isDeveloper(AppUser u, Long projectId) {
        return roleIn(u, projectId).orElse(null) == Role.DEVELOPER;
    }

    public boolean isManager(AppUser u, Long projectId) {
        return roleIn(u, projectId).orElse(null) == Role.TEST_MANAGER;
    }

    /** Loads a project the user can see (404 otherwise, so outsiders can't probe for projects). */
    public Project project(AppUser u, Long projectId) {
        Project p = projects.findById(projectId).orElseThrow(() -> notFound("Project"));
        if (roleIn(u, projectId).isEmpty()) throw notFound("Project");
        return p;
    }

    /** A project the user can see and that is not archived. Developers may still work on its defects. */
    public Project openProject(AppUser u, Long projectId) {
        Project p = project(u, projectId);
        if (p.isArchived()) throw conflict("This project is archived. Restore it in Settings to make changes");
        return p;
    }

    /** A project whose cases and runs the user may change: not archived, and not as a developer. */
    public Project writableProject(AppUser u, Long projectId) {
        Project p = openProject(u, projectId);
        if (isDeveloper(u, projectId)) throw forbidden("Developers can view test cases and runs but not change them");
        return p;
    }

    public Project managedProject(AppUser u, Long projectId) {
        Project p = project(u, projectId);
        if (!isManager(u, projectId)) throw forbidden("Only a Test Manager can do this");
        return p;
    }

    public TestModule module(AppUser u, Long moduleId) {
        TestModule m = modules.findById(moduleId).orElseThrow(() -> notFound("Module"));
        project(u, m.getProjectId());
        return m;
    }

    public TestCase testCase(AppUser u, Long caseId) {
        TestCase c = cases.findById(caseId).orElseThrow(() -> notFound("Test case"));
        project(u, c.getProjectId());
        return c;
    }

    public TestRun run(AppUser u, Long runId) {
        TestRun r = runs.findById(runId).orElseThrow(() -> notFound("Run"));
        project(u, r.getProjectId());
        return r;
    }

    /** Projects the user can see. */
    public List<Project> visibleProjects(AppUser u) {
        if (u.getRole() == Role.SUPER_ADMIN) return projects.findAllByOrderByNameAsc();
        Set<Long> ids = members.findByUserId(u.getId()).stream().map(m -> m.getProjectId()).collect(Collectors.toSet());
        return projects.findAllById(ids).stream().sorted(Comparator.comparing(Project::getName)).toList();
    }

    /** id -> {id, name, email} for showing names next to ids. */
    public Map<Long, Dto.UserRef> userRefs(Collection<Long> ids) {
        Set<Long> clean = ids.stream().filter(Objects::nonNull).collect(Collectors.toSet());
        if (clean.isEmpty()) return new HashMap<>(); // mutable maps allow get(null); Map.of() would throw
        return users.findAllById(clean).stream().map(Dto.UserRef::of)
                .collect(Collectors.toMap(Dto.UserRef::id, Function.identity()));
    }

    public Dto.UserRef userRef(Long id) {
        if (id == null) return null;
        return users.findById(id).map(Dto.UserRef::of).orElse(null);
    }

    public static String clean(String s) {
        if (s == null) return null;
        String t = s.trim();
        return t.isEmpty() ? null : t;
    }

    public static String required(String s, String field) {
        String t = clean(s);
        if (t == null) throw bad(field + " is required");
        return t;
    }
}
