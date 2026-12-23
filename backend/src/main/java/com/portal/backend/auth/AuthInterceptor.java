package com.portal.backend.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.HandlerInterceptor;

import java.util.Arrays;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Requires a valid "Authorization: Bearer <token>" on every /api/** route except the public ones
 * listed in WebConfig, and enforces @RequireRole. The logged-in user is stored as request attribute CURRENT_USER.
 */
@Component
public class AuthInterceptor implements HandlerInterceptor {

    public static final String CURRENT_USER = "currentUser";

    private final TokenService tokens;
    private final AppUserRepository users;

    public AuthInterceptor(TokenService tokens, AppUserRepository users) {
        this.tokens = tokens;
        this.users = users;
    }

    @Override
    public boolean preHandle(HttpServletRequest req, HttpServletResponse res, Object handler) {
        if ("OPTIONS".equalsIgnoreCase(req.getMethod()) || !(handler instanceof HandlerMethod method)) {
            return true; // CORS preflight, static resources
        }

        String header = req.getHeader("Authorization");
        String token = header != null && header.startsWith("Bearer ") ? header.substring(7).trim() : null;
        AppUser user = tokens.verify(token)
                .flatMap(this::load)
                .filter(AppUser::isActive)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Please log in"));
        req.setAttribute(CURRENT_USER, user);

        RequireRole rule = method.getMethodAnnotation(RequireRole.class);
        if (rule == null) rule = method.getBeanType().getAnnotation(RequireRole.class);
        if (rule != null && Arrays.stream(rule.value()).noneMatch(r -> r == user.getRole())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You don't have access to this");
        }
        return true;
    }

    /** Signed-in users, kept briefly so each API call doesn't re-read the user row. */
    private record Cached(AppUser user, long at) {}
    private static final long TTL_MS = 60_000;
    private final Map<Long, Cached> cache = new ConcurrentHashMap<>();

    private Optional<AppUser> load(Long id) {
        Cached c = cache.get(id);
        if (c != null && System.currentTimeMillis() - c.at() < TTL_MS) return Optional.of(c.user());
        Optional<AppUser> u = users.findById(id);
        u.ifPresentOrElse(x -> cache.put(id, new Cached(x, System.currentTimeMillis())), () -> cache.remove(id));
        return u;
    }

    /** Call after changing a user (role, name, password) so the next request sees it. */
    public void forget(Long id) {
        cache.remove(id);
    }
}
