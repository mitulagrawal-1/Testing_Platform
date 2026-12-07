package com.portal.backend;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class HealthController {

    private final JdbcTemplate jdbc;

    public HealthController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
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
            res.put("database", "DOWN");
            res.put("error", e.getMessage());
        }
        return res;
    }
}
