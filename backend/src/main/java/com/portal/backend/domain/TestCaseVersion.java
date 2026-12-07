package com.portal.backend.domain;

import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.List;

/** A saved copy of a test case's content, so past run results show what was actually tested. */
@Entity
@Table(name = "test_case_versions", uniqueConstraints = @UniqueConstraint(columnNames = {"test_case_id", "version"}))
public class TestCaseVersion {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "test_case_id", nullable = false)
    private Long testCaseId;

    @Column(nullable = false)
    private int version;

    @Column(nullable = false)
    private String title;

    @Column(columnDefinition = "text")
    private String preconditions;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(columnDefinition = "jsonb")
    private List<Step> steps;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private Enums.Priority priority;

    @Column(length = 40)
    private String type;

    @Column(name = "created_by", nullable = false)
    private Long createdBy;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    protected TestCaseVersion() {
    }

    public TestCaseVersion(TestCase c, Long by) {
        this.testCaseId = c.getId();
        this.version = c.getVersion();
        this.title = c.getTitle();
        this.preconditions = c.getPreconditions();
        this.steps = List.copyOf(c.getSteps());
        this.priority = c.getPriority();
        this.type = c.getType();
        this.createdBy = by;
    }

    public Long getTestCaseId() { return testCaseId; }
    public int getVersion() { return version; }
    public String getTitle() { return title; }
    public String getPreconditions() { return preconditions; }
    public List<Step> getSteps() { return steps; }
    public Enums.Priority getPriority() { return priority; }
    public String getType() { return type; }
    public Long getCreatedBy() { return createdBy; }
    public Instant getCreatedAt() { return createdAt; }
}
