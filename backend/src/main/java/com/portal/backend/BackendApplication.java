package com.portal.backend;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;

@SpringBootApplication
// considerNestedRepositories: the workflow repositories live as nested interfaces in domain.Repos
@EnableJpaRepositories(basePackages = "com.portal.backend", considerNestedRepositories = true)
public class BackendApplication {
    public static void main(String[] args) {
        SpringApplication.run(BackendApplication.class, args);
    }
}
