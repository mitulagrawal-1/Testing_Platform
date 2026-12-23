package com.portal.backend.domain;

import jakarta.persistence.*;

import java.time.Instant;

/** A screenshot or video attached to one recorded attempt on a run item, as evidence. */
@Entity
@Table(name = "run_item_attachments", indexes = @Index(columnList = "history_id"))
public class Attachment {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "item_id", nullable = false)
    private Long itemId;

    @Column(name = "history_id", nullable = false)
    private Long historyId;

    @Column(nullable = false)
    private String name;

    @Column(name = "content_type", nullable = false, length = 100)
    private String contentType;

    @Column(nullable = false)
    private byte[] data;

    @Column(name = "uploaded_by", nullable = false)
    private Long uploadedBy;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    protected Attachment() {
    }

    public Attachment(Long itemId, Long historyId, String name, String contentType, byte[] data, Long uploadedBy) {
        this.itemId = itemId;
        this.historyId = historyId;
        this.name = name;
        this.contentType = contentType;
        this.data = data;
        this.uploadedBy = uploadedBy;
    }

    public Long getId() { return id; }
    public Long getItemId() { return itemId; }
    public Long getHistoryId() { return historyId; }
    public String getName() { return name; }
    public String getContentType() { return contentType; }
    public byte[] getData() { return data; }
}
