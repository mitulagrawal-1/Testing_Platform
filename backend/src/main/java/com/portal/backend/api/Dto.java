package com.portal.backend.api;

import com.portal.backend.auth.AppUser;
import com.portal.backend.auth.Role;
import com.portal.backend.domain.Enums.*;
import com.portal.backend.domain.Step;
import com.portal.backend.domain.TestRunItem;

import java.time.Instant;
import java.time.LocalDate;
import java.util.*;

/** Response shapes shared across controllers. */
public final class Dto {
    private Dto() {
    }

    public record UserRef(Long id, String name, String email) {
        public static UserRef of(AppUser u) {
            return new UserRef(u.getId(), u.getName(), u.getEmail());
        }
    }

    public record Member(Long userId, String name, String email, Role role, Role globalRole) {}

    public record ProjectSummary(Long id, String key, String name, String description, boolean archived,
                                 Role myRole, long moduleCount, long caseCount, long activeRuns, long myOpen,
                                 long openDefects) {}

    public record ModuleView(Long id, Long parentId, String name, String description, long caseCount) {}

    public record TagView(Long id, String name, long caseCount) {}

    public record CaseSummary(Long id, String key, int number, Long moduleId, String moduleName, String title,
                              Priority priority, String type, CaseStatus status, int version, List<String> tags,
                              Instant updatedAt) {}

    public record CaseDetail(Long id, String key, int number, Long moduleId, String moduleName, String title,
                             String preconditions, List<Step> steps, Priority priority, String type,
                             CaseStatus status, int version, List<String> tags, UserRef createdBy,
                             Instant createdAt, Instant updatedAt, boolean usedInRuns) {}

    /** Result counts for a run, a module or a person. */
    public static final class Counts {
        public long total, untested, passed, failed, blocked, skipped, retest;

        public void add(Result r) {
            total++;
            switch (r) {
                case UNTESTED -> untested++;
                case PASSED -> passed++;
                case FAILED -> failed++;
                case BLOCKED -> blocked++;
                case SKIPPED -> skipped++;
                case RETEST -> retest++;
            }
        }

        public static Counts of(Collection<TestRunItem> items) {
            Counts c = new Counts();
            items.forEach(i -> c.add(i.getResult()));
            return c;
        }
    }

    public record RunSummary(Long id, Long projectId, String projectKey, String projectName, String name,
                             String build, LocalDate dueDate, RunStatus status, UserRef createdBy,
                             Instant createdAt, Instant closedAt, Counts counts, Counts mine, List<UserRef> team,
                             RunKind kind, Long parentRunId, String parentName) {}

    public record DefectSummary(Long id, String key, Long projectId, String projectKey, String title, Priority severity,
                                DefectStatus status, Long caseId, String caseKey, String caseTitle, Long runId,
                                String runName, Long runItemId, Long retestRunId, Long retestItemId, UserRef reportedBy,
                                UserRef assignee, Instant createdAt, Instant updatedAt) {}

    public record RunItemView(Long id, Long caseId, String caseKey, String title, Long moduleId, String moduleName,
                              Priority priority, String type, List<String> tags, int caseVersion,
                              int currentVersion, UserRef assignee, Result result, String comment,
                              String bugLink, UserRef executedBy, Instant executedAt) {}

    public record Breakdown(String label, Long id, Counts counts) {}
}
