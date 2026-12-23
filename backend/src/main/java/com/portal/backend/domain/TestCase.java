package com.portal.backend.domain;

import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Entity
@Table(name = "test_cases", uniqueConstraints = @UniqueConstraint(columnNames = {"project_id", "number"}))
public class TestCase {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "project_id", nullable = false)
    private Long projectId;

    /** Null: the case is not in any module. */
    @Column(name = "module_id")
    private Long moduleId;

    /** Per-project number: SHOP-42 has number 42. */
    @Column(nullable = false)
    private int number;

    @Column(nullable = false)
    private String title;

    @Column(columnDefinition = "text")
    private String preconditions;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(columnDefinition = "jsonb")
    private List<Step> steps = new ArrayList<>();

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private Enums.Priority priority = Enums.Priority.MEDIUM;

    @Column(length = 40)
    private String type;

    /** Custom field name -> value. Values of fields since removed from the project stay here, hidden. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "custom_fields", columnDefinition = "jsonb")
    private Map<String, String> customFields;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private Enums.CaseStatus status = Enums.CaseStatus.ACTIVE;

    @Column(nullable = false)
    private int version = 1;

    @ManyToMany
    @JoinTable(name = "test_case_tags",
            joinColumns = @JoinColumn(name = "test_case_id"),
            inverseJoinColumns = @JoinColumn(name = "tag_id"))
    private Set<Tag> tags = new LinkedHashSet<>();

    @Column(name = "created_by", nullable = false)
    private Long createdBy;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    protected TestCase() {
    }

    public TestCase(Long projectId, Long moduleId, int number, Long createdBy) {
        this.projectId = projectId;
        this.moduleId = moduleId;
        this.number = number;
        this.createdBy = createdBy;
    }

    public Long getId() { return id; }
    public Long getProjectId() { return projectId; }
    public Long getModuleId() { return moduleId; }
    public void setModuleId(Long moduleId) { this.moduleId = moduleId; }
    public int getNumber() { return number; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getPreconditions() { return preconditions; }
    public void setPreconditions(String preconditions) { this.preconditions = preconditions; }
    public List<Step> getSteps() { return steps; }
    public void setSteps(List<Step> steps) { this.steps = steps; }
    public Enums.Priority getPriority() { return priority; }
    public void setPriority(Enums.Priority priority) { this.priority = priority; }
    public String getType() { return type; }
    public void setType(String type) { this.type = type; }
    public Map<String, String> getCustomFields() { return customFields == null ? Map.of() : customFields; }
    public void setCustomFields(Map<String, String> customFields) { this.customFields = customFields; }
    public Enums.CaseStatus getStatus() { return status; }
    public void setStatus(Enums.CaseStatus status) { this.status = status; }
    public int getVersion() { return version; }
    public void setVersion(int version) { this.version = version; }
    public Set<Tag> getTags() { return tags; }
    public Long getCreatedBy() { return createdBy; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void touch() { this.updatedAt = Instant.now(); }
}
