package com.portal.backend.api;

import com.portal.backend.auth.AppUser;
import com.portal.backend.auth.AuthInterceptor;
import com.portal.backend.domain.Enums.CaseStatus;
import com.portal.backend.domain.Repos.ModuleRepo;
import com.portal.backend.domain.Repos.TestCaseRepo;
import com.portal.backend.domain.TestCase;
import com.portal.backend.domain.TestModule;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api")
@Transactional
public class ModuleController {

    /** Root module is level 1; Checkout > Payment > UPI is level 3. */
    static final int MAX_DEPTH = 3;

    private final Access access;
    private final ModuleRepo modules;
    private final TestCaseRepo cases;

    public ModuleController(Access access, ModuleRepo modules, TestCaseRepo cases) {
        this.access = access;
        this.modules = modules;
        this.cases = cases;
    }

    public record ModuleBody(@NotBlank @Size(max = 120) String name, @Size(max = 5000) String description, Long parentId) {}

    @GetMapping("/projects/{pid}/modules")
    @Transactional(readOnly = true)
    public List<Dto.ModuleView> list(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long pid) {
        access.project(me, pid);
        return views(pid);
    }

    @PostMapping("/projects/{pid}/modules")
    @ResponseStatus(HttpStatus.CREATED)
    public Dto.ModuleView create(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long pid,
                                 @Valid @RequestBody ModuleBody body) {
        access.writableProject(me, pid);
        checkParent(pid, null, body.parentId());
        TestModule m = modules.save(new TestModule(pid, body.parentId(), body.name().trim(), Access.clean(body.description())));
        return new Dto.ModuleView(m.getId(), m.getParentId(), m.getName(), m.getDescription(), 0);
    }

    @PutMapping("/modules/{id}")
    public Dto.ModuleView update(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                                 @Valid @RequestBody ModuleBody body) {
        TestModule m = access.module(me, id);
        access.writableProject(me, m.getProjectId());
        checkParent(m.getProjectId(), m.getId(), body.parentId());
        m.setName(body.name().trim());
        m.setDescription(Access.clean(body.description()));
        m.setParentId(body.parentId());
        return views(m.getProjectId()).stream().filter(v -> v.id().equals(id)).findFirst().orElseThrow();
    }

    /** Managers only, and only for an empty module: cases must be moved or deleted first. */
    @DeleteMapping("/modules/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id) {
        TestModule m = access.module(me, id);
        access.writableProject(me, m.getProjectId());
        if (!access.isManager(me, m.getProjectId())) throw Access.forbidden("Only a Test Manager can delete modules");
        if (modules.existsByParentId(id)) throw Access.conflict("Delete or move its sub-modules first");
        if (cases.existsByModuleId(id)) throw Access.conflict("This module still has test cases. Move or delete them first");
        modules.delete(m);
    }

    private List<Dto.ModuleView> views(Long pid) {
        Map<Long, Long> counts = cases.findByProjectIdOrderByNumberAsc(pid).stream()
                .filter(c -> c.getStatus() == CaseStatus.ACTIVE && c.getModuleId() != null)
                .collect(Collectors.groupingBy(TestCase::getModuleId, Collectors.counting()));
        return modules.findByProjectIdOrderByNameAsc(pid).stream()
                .map(m -> new Dto.ModuleView(m.getId(), m.getParentId(), m.getName(), m.getDescription(),
                        counts.getOrDefault(m.getId(), 0L)))
                .toList();
    }

    /** Parent must be in the same project, must not create a loop, and the tree stays within MAX_DEPTH. */
    private void checkParent(Long pid, Long selfId, Long parentId) {
        Map<Long, TestModule> all = modules.findByProjectIdOrderByNameAsc(pid).stream()
                .collect(Collectors.toMap(TestModule::getId, m -> m));
        int depth = 1;
        Long cur = parentId;
        while (cur != null) {
            TestModule p = all.get(cur);
            if (p == null) throw Access.bad("Parent module not found in this project");
            if (cur.equals(selfId)) throw Access.bad("A module can't be inside itself");
            depth++;
            cur = p.getParentId();
        }
        int below = selfId == null ? 0 : subtreeHeight(selfId, all) - 1;
        if (depth + below > MAX_DEPTH) throw Access.bad("Modules can be nested at most " + MAX_DEPTH + " levels deep");
    }

    private static int subtreeHeight(Long id, Map<Long, TestModule> all) {
        int max = 0;
        for (TestModule m : all.values()) {
            if (id.equals(m.getParentId())) max = Math.max(max, subtreeHeight(m.getId(), all));
        }
        return max + 1;
    }

    /** The module and all modules below it. */
    static Set<Long> subtree(Collection<Long> roots, List<TestModule> all) {
        Set<Long> out = new HashSet<>(roots);
        boolean grew = true;
        while (grew) {
            grew = false;
            for (TestModule m : all) {
                if (m.getParentId() != null && out.contains(m.getParentId()) && out.add(m.getId())) grew = true;
            }
        }
        return out;
    }
}
