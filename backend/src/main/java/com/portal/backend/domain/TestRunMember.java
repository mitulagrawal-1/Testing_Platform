package com.portal.backend.domain;

import jakarta.persistence.*;

/** A person on a run's team. */
@Entity
@Table(name = "test_run_members", uniqueConstraints = @UniqueConstraint(columnNames = {"run_id", "user_id"}))
public class TestRunMember {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "run_id", nullable = false)
    private Long runId;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    protected TestRunMember() {
    }

    public TestRunMember(Long runId, Long userId) {
        this.runId = runId;
        this.userId = userId;
    }

    public Long getRunId() { return runId; }
    public Long getUserId() { return userId; }
}
