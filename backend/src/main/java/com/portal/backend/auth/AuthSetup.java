package com.portal.backend.auth;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

@Configuration
public class AuthSetup {

    private static final Logger log = LoggerFactory.getLogger(AuthSetup.class);

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    /**
     * Older databases only allowed the roles TEST_MANAGER and TESTER (Hibernate created a CHECK constraint
     * from the enum). Drop those so SUPER_ADMIN can be stored; the API validates roles itself.
     * They also required a module on every case; ddl-auto=update never drops a NOT NULL, so do it here.
     * The DEVELOPER role no longer exists and would fail to load: those accounts become testers, off their projects
     * so they gain no write access until a manager adds them again.
     */
    @Bean
    @Order(0)
    public ApplicationRunner relaxOldConstraints(JdbcTemplate jdbc) {
        return args -> {
            for (String sql : new String[] {
                    "ALTER TABLE app_users DROP CONSTRAINT IF EXISTS app_users_role_check",
                    "ALTER TABLE project_members DROP CONSTRAINT IF EXISTS project_members_role_check",
                    "DELETE FROM project_members WHERE role = 'DEVELOPER'",
                    "UPDATE app_users SET role = 'TESTER' WHERE role = 'DEVELOPER'",
                    "ALTER TABLE test_cases ALTER COLUMN module_id DROP NOT NULL"}) {
                try {
                    jdbc.execute(sql);
                } catch (Exception e) {
                    log.warn("Could not update old data: {}", e.getMessage());
                }
            }
        };
    }

    /**
     * Makes sure a Super Admin exists: the ADMIN_EMAIL account is promoted, or created from
     * ADMIN_EMAIL / ADMIN_PASSWORD. Does nothing once any Super Admin exists.
     */
    @Bean
    @Order(1) // before SampleData, which needs an admin or manager to own the demo projects
    public ApplicationRunner seedFirstAdmin(AppUserRepository users, PasswordEncoder encoder,
                                            @Value("${app.auth.admin-email:}") String email,
                                            @Value("${app.auth.admin-password:}") String password,
                                            @Value("${app.auth.admin-name:Super Admin}") String name) {
        return args -> {
            if (users.existsByRole(Role.SUPER_ADMIN)) return;
            if (email.isBlank()) {
                log.warn("No Super Admin exists yet. Set ADMIN_EMAIL and ADMIN_PASSWORD to create one.");
                return;
            }
            var existing = users.findByEmailIgnoreCase(email.trim());
            if (existing.isPresent()) {
                existing.get().setRole(Role.SUPER_ADMIN);
                users.save(existing.get());
                log.info("Made the ADMIN_EMAIL account a Super Admin.");
                return;
            }
            if (password.length() < 8) {
                log.warn("ADMIN_PASSWORD must be at least 8 characters; Super Admin not created.");
                return;
            }
            users.save(new AppUser(email.trim().toLowerCase(), name.trim(), encoder.encode(password), Role.SUPER_ADMIN));
            log.info("Created the first Super Admin account.");
        };
    }
}
