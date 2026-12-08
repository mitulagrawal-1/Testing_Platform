package com.portal.backend.domain;

import jakarta.persistence.*;

import java.time.Instant;

/** A bug logged against a failed case in a run, worked on by a developer and verified by a retest. */
@Entity
@Table(name = "defects", uniqueConstraints = @UniqueConstraint(columnNames = {"project_id", "number"}), indexes = {
        @Index(name = "ix_defects_project", columnList = "project_id"),
        @Index(name = "ix_defects_assignee", columnList = "assignee_id"),
        @Index(name = "ix_defects_reporter", columnList = "reported_by"),
        @Index(name = "ix_defects_retest_item", columnList = "retest_item_id")})
public class Defect {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "project_id", nullable = false)
    private Long projectId;

    @Column(nullable = false)
    private int number;

    @Column(nullable = false, length = 300)
    private String title;

    @Column(columnDefinition = "text")
    private String description;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private Enums.Priority severity = Enums.Priority.MEDIUM;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private Enums.DefectStatus status = Enums.DefectStatus.OPEN;

    @Column(name = "test_case_id", nullable = false)
    private Long testCaseId;

    @Column(name = "run_id", nullable = false)
    private Long runId;

    @Column(name = "run_item_id", nullable = false)
    private Long runItemId;

    @Column(name = "reported_by", nullable = false)
    private Long reportedBy;

    @Column(name = "assignee_id")
    private Long assigneeId;

    @Column(name = "fix_note", columnDefinition = "text")
    private String fixNote;

    @Column(name = "retest_run_id")
    private Long retestRunId;

    @Column(name = "retest_item_id")
    private Long retestItemId;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    @Column(name = "fixed_at")
    private Instant fixedAt;

    @Column(name = "closed_at")
    private Instant closedAt;

    protected Defect() {
    }

    public Defect(Long projectId, int number, Long testCaseId, Long runId, Long runItemId, Long reportedBy) {
        this.projectId = projectId;
        this.number = number;
        this.testCaseId = testCaseId;
        this.runId = runId;
        this.runItemId = runItemId;
        this.reportedBy = reportedBy;
    }

    public Long getId() { return id; }
    public Long getProjectId() { return projectId; }
    public int getNumber() { return number; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public Enums.Priority getSeverity() { return severity; }
    public void setSeverity(Enums.Priority severity) { this.severity = severity; }
    public Enums.DefectStatus getStatus() { return status; }
    public Long getTestCaseId() { return testCaseId; }
    public Long getRunId() { return runId; }
    public Long getRunItemId() { return runItemId; }
    public Long getReportedBy() { return reportedBy; }
    public Long getAssigneeId() { return assigneeId; }
    public void setAssigneeId(Long assigneeId) { this.assigneeId = assigneeId; touch(); }
    public String getFixNote() { return fixNote; }
    public Long getRetestRunId() { return retestRunId; }
    public Long getRetestItemId() { return retestItemId; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getFixedAt() { return fixedAt; }
    public Instant getClosedAt() { return closedAt; }

    public void touch() { this.updatedAt = Instant.now(); }

    public void setStatus(Enums.DefectStatus s) {
        this.status = s;
        this.closedAt = s == Enums.DefectStatus.CLOSED ? Instant.now() : null;
        touch();
    }

    public void markFixed(String note, Long retestRunId, Long retestItemId) {
        this.fixNote = note;
        this.retestRunId = retestRunId;
        this.retestItemId = retestItemId;
        this.fixedAt = Instant.now();
        setStatus(Enums.DefectStatus.FIXED);
    }
}
