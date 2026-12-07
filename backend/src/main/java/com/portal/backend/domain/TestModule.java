package com.portal.backend.domain;

import jakarta.persistence.*;

/** A module (Login, Cart, ...). parentId makes sub-modules. Named TestModule to avoid java.lang.Module. */
@Entity
@Table(name = "modules")
public class TestModule {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "project_id", nullable = false)
    private Long projectId;

    @Column(name = "parent_id")
    private Long parentId;

    @Column(nullable = false)
    private String name;

    @Column(columnDefinition = "text")
    private String description;

    protected TestModule() {
    }

    public TestModule(Long projectId, Long parentId, String name, String description) {
        this.projectId = projectId;
        this.parentId = parentId;
        this.name = name;
        this.description = description;
    }

    public Long getId() { return id; }
    public Long getProjectId() { return projectId; }
    public Long getParentId() { return parentId; }
    public void setParentId(Long parentId) { this.parentId = parentId; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
}
