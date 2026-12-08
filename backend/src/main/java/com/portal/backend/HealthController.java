package com.portal.backend;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class HealthController {

    private static final Logger log = LoggerFactory.getLogger(HealthController.class);

    private final JdbcTemplate jdbc;

    public HealthController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Cheap liveness check that never touches the database (used to keep the server awake). */
    @GetMapping("/ping")
    public Map<String, String> ping() {
        return Map.of("status", "ok");
    }

    // Home page calls this to show "Backend OK / Database OK"
    @GetMapping("/health")
    public Map<String, Object> health() {
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("backend", "UP");
        try {
            String dbTime = jdbc.queryForObject("SELECT now()::text", String.class);
            res.put("database", "UP");
            res.put("dbTime", dbTime);
        } catch (Exception e) {
            // Log the details server-side only: DB errors can contain the host and username.
            log.warn("Database health check failed", e);
            res.put("database", "DOWN");
            res.put("error", "Database unavailable");
        }
        return res;
    }
}
