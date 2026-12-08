package com.portal.backend.domain;

import jakarta.persistence.*;

import java.time.Instant;

/** An in-app message for one person, e.g. "AMZ-D3 is ready for retest". */
@Entity
@Table(name = "notifications", indexes = @Index(name = "ix_notifications_user", columnList = "user_id, created_at"))
public class Notification {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(nullable = false, length = 24)
    private String kind;

    @Column(nullable = false, length = 300)
    private String title;

    @Column(columnDefinition = "text")
    private String body;

    /** Frontend path to open, e.g. /defects/12 */
    @Column(length = 300)
    private String link;

    @Column(name = "is_read", nullable = false)
    private boolean read;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    protected Notification() {
    }

    public Notification(Long userId, String kind, String title, String body, String link) {
        this.userId = userId;
        this.kind = kind;
        this.title = title.length() > 300 ? title.substring(0, 297) + "..." : title;
        this.body = body;
        this.link = link;
    }

    public Long getId() { return id; }
    public Long getUserId() { return userId; }
    public String getKind() { return kind; }
    public String getTitle() { return title; }
    public String getBody() { return body; }
    public String getLink() { return link; }
    public boolean isRead() { return read; }
    public void setRead(boolean read) { this.read = read; }
    public Instant getCreatedAt() { return createdAt; }
}
