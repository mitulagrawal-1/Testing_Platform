package com.portal.backend.domain;

import jakarta.persistence.*;

import java.time.Instant;
import java.time.LocalDate;

@Entity
@Table(name = "test_runs")
public class TestRun {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "project_id", nullable = false)
    private Long projectId;

    @Column(nullable = false)
    private String name;

    @Column(columnDefinition = "text")
    private String description;

    @Column(length = 100)
    private String build;

    @Column(name = "due_date")
    private LocalDate dueDate;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private Enums.RunStatus status = Enums.RunStatus.NOT_STARTED;

    @Column(name = "created_by", nullable = false)
    private Long createdBy;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "closed_at")
    private Instant closedAt;

    /** Null on rows created before run kinds existed; read as ROUTINE. */
    @Enumerated(EnumType.STRING)
    @Column(length = 16)
    private Enums.RunKind kind;

    /** For a RETEST run: the routine run whose failed cases it re-checks. */
    @Column(name = "parent_run_id")
    private Long parentRunId;

    protected TestRun() {
    }

    public TestRun(Long projectId, String name, Long createdBy) {
        this.projectId = projectId;
        this.name = name;
        this.createdBy = createdBy;
    }

    public Long getId() { return id; }
    public Long getProjectId() { return projectId; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public String getBuild() { return build; }
    public void setBuild(String build) { this.build = build; }
    public LocalDate getDueDate() { return dueDate; }
    public void setDueDate(LocalDate dueDate) { this.dueDate = dueDate; }
    public Enums.RunStatus getStatus() { return status; }
    public void setStatus(Enums.RunStatus status) { this.status = status; }
    public Long getCreatedBy() { return createdBy; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getClosedAt() { return closedAt; }
    public void setClosedAt(Instant closedAt) { this.closedAt = closedAt; }
    public Enums.RunKind getKind() { return kind == null ? Enums.RunKind.ROUTINE : kind; }
    public void setKind(Enums.RunKind kind) { this.kind = kind; }
    public Long getParentRunId() { return parentRunId; }
    public void setParentRunId(Long parentRunId) { this.parentRunId = parentRunId; }
}
