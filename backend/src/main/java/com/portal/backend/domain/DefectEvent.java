package com.portal.backend.domain;

import jakarta.persistence.*;

import java.time.Instant;

/** One line in a defect's timeline: a status change, an assignment or a comment. */
@Entity
@Table(name = "defect_events", indexes = @Index(name = "ix_defect_events_defect", columnList = "defect_id"))
public class DefectEvent {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "defect_id", nullable = false)
    private Long defectId;

    @Column(name = "user_id")
    private Long userId;

    /** CREATED, ASSIGNED, STARTED, FIXED, RETEST_PASSED, RETEST_FAILED, REOPENED, CLOSED, COMMENT */
    @Column(nullable = false, length = 24)
    private String kind;

    @Column(columnDefinition = "text")
    private String note;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    protected DefectEvent() {
    }

    public DefectEvent(Long defectId, Long userId, String kind, String note) {
        this.defectId = defectId;
        this.userId = userId;
        this.kind = kind;
        this.note = note;
    }

    public Long getId() { return id; }
    public Long getDefectId() { return defectId; }
    public Long getUserId() { return userId; }
    public String getKind() { return kind; }
    public String getNote() { return note; }
    public Instant getCreatedAt() { return createdAt; }
}
