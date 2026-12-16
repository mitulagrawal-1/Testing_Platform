package com.portal.backend.domain;

import jakarta.persistence.*;

import java.time.Instant;

/** One test case inside one run, with that run's assignee and latest result. */
@Entity
@Table(name = "test_run_items", uniqueConstraints = @UniqueConstraint(columnNames = {"run_id", "test_case_id"}))
public class TestRunItem {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "run_id", nullable = false)
    private Long runId;

    @Column(name = "test_case_id", nullable = false)
    private Long testCaseId;

    @Column(name = "case_version", nullable = false)
    private int caseVersion;

    @Column(name = "assignee_id")
    private Long assigneeId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private Enums.Result result = Enums.Result.UNTESTED;

    @Column(columnDefinition = "text")
    private String comment;

    @Column(name = "bug_link", length = 500)
    private String bugLink;

    /** Where it was tested, e.g. "Windows 11" and "Chrome 131". */
    @Column(length = 60)
    private String os;

    @Column(length = 60)
    private String browser;

    @Column(name = "executed_by")
    private Long executedBy;

    @Column(name = "executed_at")
    private Instant executedAt;

    protected TestRunItem() {
    }

    public TestRunItem(Long runId, Long testCaseId, int caseVersion) {
        this.runId = runId;
        this.testCaseId = testCaseId;
        this.caseVersion = caseVersion;
    }

    public Long getId() { return id; }
    public Long getRunId() { return runId; }
    public Long getTestCaseId() { return testCaseId; }
    public int getCaseVersion() { return caseVersion; }
    public Long getAssigneeId() { return assigneeId; }
    public void setAssigneeId(Long assigneeId) { this.assigneeId = assigneeId; }
    public Enums.Result getResult() { return result; }
    public String getComment() { return comment; }
    public String getBugLink() { return bugLink; }
    public String getOs() { return os; }
    public String getBrowser() { return browser; }
    public Long getExecutedBy() { return executedBy; }
    public Instant getExecutedAt() { return executedAt; }

    /** Puts the case back in the queue for another attempt (past attempts stay in the history). */
    public void resetForRetest(Long assignee, int version) {
        this.result = Enums.Result.UNTESTED;
        this.comment = null;
        this.bugLink = null;
        this.os = null;
        this.browser = null;
        this.assigneeId = assignee;
        this.caseVersion = version;
    }

    /** For results nobody tested on a particular OS or browser (skips, sample data). */
    public void record(Enums.Result result, String comment, String bugLink, Long by) {
        record(result, comment, bugLink, null, null, by, Instant.now());
    }

    /** {@code at} is in the past when importing old results, which keep their original time. */
    public void record(Enums.Result result, String comment, String bugLink, String os, String browser, Long by, Instant at) {
        this.result = result;
        this.comment = comment;
        this.bugLink = bugLink;
        this.os = os;
        this.browser = browser;
        this.executedBy = by;
        this.executedAt = at;
    }
}
