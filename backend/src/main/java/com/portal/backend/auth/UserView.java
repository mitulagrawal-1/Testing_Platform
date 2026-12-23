package com.portal.backend.auth;

import java.time.Instant;

/** What the API returns for a user: never the password hash. */
public record UserView(Long id, String email, String name, Role role, boolean active, Instant createdAt) {
    public static UserView of(AppUser u) {
        return new UserView(u.getId(), u.getEmail(), u.getName(), u.getRole(), u.isActive(), u.getCreatedAt());
    }
}
