package com.portal.backend.domain;

import jakarta.persistence.*;

import java.time.Instant;

@Entity
@org.hibernate.annotations.DynamicUpdate // a rename never writes back stale case/defect counters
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

    /** Null on rows created before defects existed. */
    @Column(name = "defect_seq")
    private Integer defectSeq;

    public int nextDefectNumber() {
        defectSeq = (defectSeq == null ? 0 : defectSeq) + 1;
        return defectSeq;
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
    public Instant getCreatedAt() { return createdAt; }
}
