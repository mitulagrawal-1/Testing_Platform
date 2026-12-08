package com.portal.backend.auth;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

/** User management: Testing Managers only. */
@RestController
@RequestMapping("/api/users")
@RequireRole(Role.SUPER_ADMIN)
public class UserController {

    private final AppUserRepository users;
    private final PasswordEncoder encoder;
    private final AuthInterceptor auth;
    private final com.portal.backend.domain.Repos.ProjectMemberRepo members;

    public UserController(AppUserRepository users, PasswordEncoder encoder, AuthInterceptor auth,
                          com.portal.backend.domain.Repos.ProjectMemberRepo members) {
        this.members = members;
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

    public record UpdateUserRequest(@Size(max = 100) String name, Role role, @Size(min = 8, max = 72) String password) {}

    /** Rename, change global role, or reset a password. A manager can't demote themself, so there's always one. */
    @PutMapping("/{id}")
    public UserView update(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                           @Valid @RequestBody UpdateUserRequest body) {
        AppUser u = users.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
        if (body.name() != null && !body.name().isBlank()) u.setName(body.name().trim());
        if (body.role() != null) {
            if (u.getId().equals(me.getId()) && body.role() != Role.SUPER_ADMIN) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "You can't remove your own Super Admin role");
            }
            Role before = u.getRole();
            u.setRole(body.role());
            // A developer is a developer on every project they are on; leaving that role makes them a tester there.
            if ((before == Role.DEVELOPER) != (body.role() == Role.DEVELOPER)) {
                var mine = members.findByUserId(u.getId());
                mine.forEach(m -> m.setRole(body.role() == Role.DEVELOPER ? Role.DEVELOPER : Role.TESTER));
                members.saveAll(mine);
            }
        }
        if (body.password() != null) u.setPasswordHash(encoder.encode(body.password()));
        UserView saved = UserView.of(users.save(u));
        auth.forget(id);
        return saved;
    }
}
