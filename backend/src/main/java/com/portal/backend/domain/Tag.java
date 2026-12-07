package com.portal.backend.domain;

import jakarta.persistence.*;

/** A project-wide tag. Names are stored lower-case, so Smoke and smoke are the same tag. */
@Entity
@Table(name = "tags", uniqueConstraints = @UniqueConstraint(columnNames = {"project_id", "name"}))
public class Tag {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "project_id", nullable = false)
    private Long projectId;

    @Column(nullable = false, length = 40)
    private String name;

    protected Tag() {
    }

    public Tag(Long projectId, String name) {
        this.projectId = projectId;
        this.name = name;
    }

    public Long getId() { return id; }
    public Long getProjectId() { return projectId; }
    public String getName() { return name; }
}
