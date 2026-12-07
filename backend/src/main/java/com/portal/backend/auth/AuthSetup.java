package com.portal.backend.auth;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

@Configuration
public class AuthSetup {

    private static final Logger log = LoggerFactory.getLogger(AuthSetup.class);

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    /** Creates the first Testing Manager from ADMIN_EMAIL / ADMIN_PASSWORD if there is none yet. */
    @Bean
    @Order(1) // before SampleData, which needs a manager to own the demo projects
    public ApplicationRunner seedFirstManager(AppUserRepository users, PasswordEncoder encoder,
                                              @Value("${app.auth.admin-email:}") String email,
                                              @Value("${app.auth.admin-password:}") String password,
                                              @Value("${app.auth.admin-name:Test Manager}") String name) {
        return args -> {
            if (users.existsByRole(Role.TEST_MANAGER)) return;
            if (email.isBlank() || password.isBlank()) {
                log.warn("No Testing Manager exists yet. Set ADMIN_EMAIL and ADMIN_PASSWORD to create one.");
                return;
            }
            if (password.length() < 8) {
                log.warn("ADMIN_PASSWORD must be at least 8 characters; first manager not created.");
                return;
            }
            users.save(new AppUser(email.trim().toLowerCase(), name.trim(), encoder.encode(password), Role.TEST_MANAGER));
            log.info("Created the first Testing Manager account.");
        };
    }
}
