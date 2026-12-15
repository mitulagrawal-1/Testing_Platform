package com.portal.backend.domain;

import jakarta.persistence.*;

import java.time.Instant;

/** A module or tag change on a case. Kept apart from versions, which record only what a run tests. */
@Entity
@Table(name = "test_case_changes", indexes = @Index(name = "ix_test_case_changes_case", columnList = "test_case_id"))
public class CaseChange {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "test_case_id", nullable = false)
    private Long testCaseId;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(nullable = false, columnDefinition = "text")
    private String note;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    protected CaseChange() {
    }

    public CaseChange(Long testCaseId, Long userId, String note) {
        this.testCaseId = testCaseId;
        this.userId = userId;
        this.note = note;
    }

    public Long getUserId() { return userId; }
    public String getNote() { return note; }
    public Instant getCreatedAt() { return createdAt; }
}
