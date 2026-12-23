package com.portal.backend.domain;

import jakarta.persistence.*;

import java.time.Instant;

/** Every recorded attempt on a run item; the item itself holds the latest one. */
@Entity
@Table(name = "test_run_item_history")
public class TestRunItemHistory {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "item_id", nullable = false)
    private Long itemId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private Enums.Result result;

    @Column(columnDefinition = "text")
    private String comment;

    @Column(name = "bug_link", length = 500)
    private String bugLink;

    /** Where it was tested, e.g. "Windows 11" and "Chrome 131". */
    @Column(length = 60)
    private String os;

    @Column(length = 60)
    private String browser;

    /** Where a screen recording of this attempt is hosted (Loom, Drive...). */
    @Column(name = "video_link", length = 2000)
    private String videoLink;

    @Column(name = "executed_by", nullable = false)
    private Long executedBy;

    @Column(name = "executed_at", nullable = false)
    private Instant executedAt;

    protected TestRunItemHistory() {
    }

    public TestRunItemHistory(TestRunItem item, String videoLink) {
        this(item);
        this.videoLink = videoLink;
    }

    public TestRunItemHistory(TestRunItem item) {
        this.itemId = item.getId();
        this.result = item.getResult();
        this.comment = item.getComment();
        this.bugLink = item.getBugLink();
        this.os = item.getOs();
        this.browser = item.getBrowser();
        this.executedBy = item.getExecutedBy();
        this.executedAt = item.getExecutedAt();
    }

    public Long getId() { return id; }
    public Long getItemId() { return itemId; }
    public Enums.Result getResult() { return result; }
    public String getComment() { return comment; }
    public String getBugLink() { return bugLink; }
    public String getVideoLink() { return videoLink; }
    public String getOs() { return os; }
    public String getBrowser() { return browser; }
    public Long getExecutedBy() { return executedBy; }
    public Instant getExecutedAt() { return executedAt; }
}
