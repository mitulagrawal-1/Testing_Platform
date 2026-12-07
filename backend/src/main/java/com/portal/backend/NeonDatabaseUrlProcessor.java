package com.portal.backend;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.env.EnvironmentPostProcessor;
import org.springframework.core.Ordered;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;

import java.io.IOException;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Lets the backend use the DATABASE_URL that `neon init` writes to .env.local.
 *
 * If DB_URL is set (e.g. on Render), nothing changes. Otherwise DATABASE_URL is taken
 * from the environment, or from .env.local in the working dir or its parent (repo root),
 * and turned into spring.datasource.url / username / password.
 */
public class NeonDatabaseUrlProcessor implements EnvironmentPostProcessor, Ordered {

    private static final List<Path> ENV_FILES = List.of(Path.of(".env.local"), Path.of("..", ".env.local"));

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment env, SpringApplication app) {
        if (hasText(env.getProperty("DB_URL"))) {
            return;
        }
        String databaseUrl = env.getProperty("DATABASE_URL");
        if (!hasText(databaseUrl)) {
            databaseUrl = readFromEnvFiles("DATABASE_URL");
        }
        if (!hasText(databaseUrl)) {
            return;
        }
        env.getPropertySources().addFirst(new MapPropertySource("neonDatabaseUrl", toDatasourceProps(databaseUrl)));
    }

    static Map<String, Object> toDatasourceProps(String databaseUrl) {
        URI uri = URI.create(databaseUrl.trim());
        Map<String, Object> props = new HashMap<>();

        String userInfo = uri.getRawUserInfo();
        if (userInfo != null) {
            int colon = userInfo.indexOf(':');
            String user = colon >= 0 ? userInfo.substring(0, colon) : userInfo;
            props.put("spring.datasource.username", decode(user));
            if (colon >= 0) {
                props.put("spring.datasource.password", decode(userInfo.substring(colon + 1)));
            }
        }

        StringBuilder jdbc = new StringBuilder("jdbc:postgresql://").append(uri.getHost());
        if (uri.getPort() > 0) {
            jdbc.append(':').append(uri.getPort());
        }
        jdbc.append(uri.getRawPath() == null || uri.getRawPath().isEmpty() ? "/" : uri.getRawPath());

        List<String> params = new ArrayList<>();
        if (uri.getRawQuery() != null) {
            for (String p : uri.getRawQuery().split("&")) {
                if (p.isEmpty()) continue;
                // libpq name -> pgjdbc name
                params.add(p.startsWith("channel_binding=") ? "channelBinding=" + p.substring(16) : p);
            }
        }
        if (params.stream().noneMatch(p -> p.startsWith("sslmode="))) {
            params.add("sslmode=require");
        }
        jdbc.append('?').append(String.join("&", params));

        props.put("spring.datasource.url", jdbc.toString());
        return props;
    }

    private static String readFromEnvFiles(String key) {
        for (Path file : ENV_FILES) {
            if (!Files.isRegularFile(file)) continue;
            try {
                for (String line : Files.readAllLines(file, StandardCharsets.UTF_8)) {
                    String l = line.trim();
                    if (l.startsWith("export ")) l = l.substring(7).trim();
                    if (!l.startsWith(key + "=")) continue;
                    String v = l.substring(key.length() + 1).trim();
                    if (v.length() >= 2 && (v.startsWith("\"") && v.endsWith("\"") || v.startsWith("'") && v.endsWith("'"))) {
                        v = v.substring(1, v.length() - 1);
                    }
                    return v;
                }
            } catch (IOException ignored) {
                // try the next file
            }
        }
        return null;
    }

    private static String decode(String s) {
        return URLDecoder.decode(s.replace("+", "%2B"), StandardCharsets.UTF_8);
    }

    private static boolean hasText(String s) {
        return s != null && !s.isBlank();
    }

    @Override
    public int getOrder() {
        return Ordered.LOWEST_PRECEDENCE;
    }
}
