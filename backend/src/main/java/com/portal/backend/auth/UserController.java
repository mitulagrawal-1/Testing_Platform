package com.portal.backend.auth;

import com.portal.backend.domain.Enums.RunStatus;
import com.portal.backend.domain.Repos.*;
import com.portal.backend.domain.TestRun;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

/** User management: Super Admins only. */
@RestController
@RequestMapping("/api/users")
@RequireRole(Role.SUPER_ADMIN)
public class UserController {

    private final AppUserRepository users;
    private final PasswordEncoder encoder;
    private final AuthInterceptor auth;

    private final ProjectMemberRepo members;
    private final TestRunRepo runs;
    private final TestRunMemberRepo team;
    private final TestRunItemRepo items;

    public UserController(AppUserRepository users, PasswordEncoder encoder, AuthInterceptor auth, ProjectMemberRepo members,
                          TestRunRepo runs, TestRunMemberRepo team, TestRunItemRepo items) {
        this.members = members;
        this.runs = runs;
        this.team = team;
        this.items = items;
        this.auth = auth;
        this.users = users;
        this.encoder = encoder;
    }

    public record CreateUserRequest(
            @NotBlank @Size(max = 100) String name,
            @NotBlank @Email @Size(max = 200) String email,
            @NotBlank @Size(min = 8, max = 72) String password,
            @NotNull Role role) {}

    @GetMapping
    public List<UserView> list() {
        return users.findAllByOrderByCreatedAtDesc().stream().map(UserView::of).toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public UserView create(@Valid @RequestBody CreateUserRequest body) {
        String email = body.email().trim().toLowerCase();
        if (users.existsByEmailIgnoreCase(email)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "A user with that email already exists");
        }
        AppUser saved = users.save(new AppUser(email, body.name().trim(), encoder.encode(body.password()), body.role()));
        return UserView.of(saved);
    }

    public record UpdateUserRequest(@Size(max = 100) String name, @Email @Size(max = 200) String email, Role role,
                                    @Size(min = 8, max = 72) String password, Boolean active) {}

    /** Edit details, change global role, reset a password, or (de)activate. Admins can't demote or deactivate themself, so there's always one. */
    @PutMapping("/{id}")
    @Transactional
    public UserView update(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                           @Valid @RequestBody UpdateUserRequest body) {
        AppUser u = users.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
        if (body.name() != null && !body.name().isBlank()) u.setName(body.name().trim());
        if (body.email() != null && !body.email().isBlank()) {
            String email = body.email().trim().toLowerCase();
            if (users.findByEmailIgnoreCase(email).filter(x -> !x.getId().equals(id)).isPresent()) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "A user with that email already exists");
            }
            u.setEmail(email);
        }
        if (body.active() != null) {
            if (id.equals(me.getId()) && !body.active()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "You can't deactivate your own account");
            }
            if (!body.active()) leaveOpenRuns(id);
            u.setActive(body.active());
        }
        if (body.role() != null) {
            if (u.getId().equals(me.getId()) && body.role() != Role.SUPER_ADMIN) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "You can't remove your own Super Admin role");
            }
            u.setRole(body.role());
        }
        if (body.password() != null) u.setPasswordHash(encoder.encode(body.password()));
        UserView saved = UserView.of(users.saveAndFlush(u));
        forgetAfterCommit(id);
        return saved;
    }

    /** Only for accounts without history, such as one added by mistake: past results must keep their tester's name. */
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void delete(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id) {
        AppUser u = users.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
        if (id.equals(me.getId())) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "You can't delete your own account");
        if (users.hasHistory(id)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, u.getName() + " has test history, so the account can't be deleted. Deactivate it instead");
        }
        items.findByAssigneeId(id).forEach(i -> i.setAssigneeId(null));
        team.deleteByUserId(id);
        members.deleteByUserId(id);
        users.delete(u);
        forgetAfterCommit(id);
    }

    /** Don't leave their work stranded: takes them off open runs and hands back their cases there. */
    private void leaveOpenRuns(Long userId) {
        List<Long> open = runs.findByStatusNot(RunStatus.COMPLETED).stream().map(TestRun::getId).toList();
        if (open.isEmpty()) return;
        team.deleteByRunIdInAndUserId(open, userId);
        items.findByAssigneeIdAndRunIdIn(userId, open).forEach(i -> i.setAssigneeId(null));
    }

    /** Any earlier, a request running meanwhile could cache the old account again and keep them signed in. */
    private void forgetAfterCommit(Long id) {
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                auth.forget(id);
            }
        });
    }
}
