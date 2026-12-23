package com.portal.backend.domain;

import jakarta.persistence.*;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.List;

@Entity
@org.hibernate.annotations.DynamicUpdate // a rename never writes back a stale case counter
@Table(name = "projects")
public class Project {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Short code used in case IDs, e.g. SHOP in SHOP-42. */
    @Column(name = "project_key", nullable = false, unique = true, length = 10)
    private String key;

    @Column(nullable = false)
    private String name;

    @Column(columnDefinition = "text")
    private String description;

    @Column(name = "created_by", nullable = false)
    private Long createdBy;

    @Column(nullable = false)
    private boolean archived;

    /** Last case number handed out in this project. */
    @Column(name = "case_seq", nullable = false)
    private int caseSeq;

    /** Names of this project's extra test case fields, in display order. Null in projects older than the feature. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "custom_fields", columnDefinition = "jsonb")
    private List<String> customFields;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    protected Project() {
    }

    public Project(String key, String name, String description, Long createdBy) {
        this.key = key;
        this.name = name;
        this.description = description;
        this.createdBy = createdBy;
    }

    public int nextCaseNumber() {
        return ++caseSeq;
    }

    public Long getId() { return id; }
    public String getKey() { return key; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public Long getCreatedBy() { return createdBy; }
    public boolean isArchived() { return archived; }
    public void setArchived(boolean archived) { this.archived = archived; }
    public List<String> getCustomFields() { return customFields == null ? List.of() : customFields; }
    public void setCustomFields(List<String> customFields) { this.customFields = customFields; }
    public Instant getCreatedAt() { return createdAt; }
}
