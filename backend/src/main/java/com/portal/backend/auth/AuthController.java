package com.portal.backend.auth;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AppUserRepository users;
    private final PasswordEncoder encoder;
    private final TokenService tokens;
    private final AuthInterceptor auth;
    // Checked when the email is unknown, so "no such user" and "wrong password" take the same time.
    private final String dummyHash;

    public AuthController(AppUserRepository users, PasswordEncoder encoder, TokenService tokens, AuthInterceptor auth) {
        this.auth = auth;
        this.users = users;
        this.encoder = encoder;
        this.tokens = tokens;
        this.dummyHash = encoder.encode("not-a-real-password");
    }

    public record LoginRequest(@NotBlank String email, @NotBlank String password) {}
    public record LoginResponse(String token, UserView user) {}

    @PostMapping("/login")
    public LoginResponse login(@Valid @RequestBody LoginRequest body) {
        var user = users.findByEmailIgnoreCase(body.email().trim());
        boolean ok = encoder.matches(body.password(), user.map(AppUser::getPasswordHash).orElse(dummyHash));
        if (user.isEmpty() || !ok) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Wrong email or password");
        }
        if (!user.get().isActive()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "This account is deactivated. Ask a Super Admin to reactivate it");
        }
        return new LoginResponse(tokens.issue(user.get().getId()), UserView.of(user.get()));
    }

    @GetMapping("/me")
    public UserView me(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me) {
        return UserView.of(me);
    }

    public record ChangePassword(@NotBlank String currentPassword,
                                 @NotBlank @jakarta.validation.constraints.Size(min = 8, max = 72) String newPassword) {}

    @PostMapping("/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void changePassword(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me,
                               @Valid @RequestBody ChangePassword body) {
        if (!encoder.matches(body.currentPassword(), me.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Current password is wrong");
        }
        me.setPasswordHash(encoder.encode(body.newPassword()));
        users.save(me);
        auth.forget(me.getId());
    }
}
