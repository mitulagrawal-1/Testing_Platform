package com.portal.backend.domain;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

/** Spring Data repositories for the workflow entities. */
public final class Repos {
    private Repos() {
    }

    public interface ProjectRepo extends JpaRepository<Project, Long> {
        boolean existsByKeyIgnoreCase(String key);
        List<Project> findAllByOrderByNameAsc();
    }

    public interface ProjectMemberRepo extends JpaRepository<ProjectMember, Long> {
        List<ProjectMember> findByProjectId(Long projectId);
        List<ProjectMember> findByUserId(Long userId);
        Optional<ProjectMember> findByProjectIdAndUserId(Long projectId, Long userId);
    }

    public interface ModuleRepo extends JpaRepository<TestModule, Long> {
        List<TestModule> findByProjectIdOrderByNameAsc(Long projectId);
        boolean existsByParentId(Long parentId);
        long countByProjectId(Long projectId);

        /** [projectId, count] rows, one query for many projects. */
        @Query("select m.projectId, count(m) from TestModule m where m.projectId in :ids group by m.projectId")
        List<Object[]> countPerProject(@Param("ids") Collection<Long> ids);
    }

    public interface TagRepo extends JpaRepository<Tag, Long> {
        List<Tag> findByProjectIdOrderByNameAsc(Long projectId);
        Optional<Tag> findByProjectIdAndName(Long projectId, String name);
    }

    public interface TestCaseRepo extends JpaRepository<TestCase, Long> {
        List<TestCase> findByProjectIdOrderByNumberAsc(Long projectId);
        boolean existsByModuleId(Long moduleId);
        long countByProjectIdAndStatus(Long projectId, Enums.CaseStatus status);

        @Query("select c.projectId, count(c) from TestCase c where c.projectId in :ids and c.status = :status group by c.projectId")
        List<Object[]> countPerProject(@Param("ids") Collection<Long> ids, @Param("status") Enums.CaseStatus status);
    }

    public interface TestCaseVersionRepo extends JpaRepository<TestCaseVersion, Long> {
        Optional<TestCaseVersion> findByTestCaseIdAndVersion(Long testCaseId, int version);
        List<TestCaseVersion> findByTestCaseIdOrderByVersionDesc(Long testCaseId);
        void deleteByTestCaseId(Long testCaseId);
    }

    public interface CaseChangeRepo extends JpaRepository<CaseChange, Long> {
        List<CaseChange> findByTestCaseIdOrderByCreatedAtDesc(Long testCaseId);
        void deleteByTestCaseId(Long testCaseId);
    }

    public interface TestRunRepo extends JpaRepository<TestRun, Long> {
        List<TestRun> findByProjectIdOrderByCreatedAtDesc(Long projectId);
        List<TestRun> findByIdIn(Collection<Long> ids);
        List<TestRun> findByProjectIdIn(Collection<Long> projectIds);
        List<TestRun> findByParentRunIdOrderByCreatedAtDesc(Long parentRunId);
        List<TestRun> findByParentRunIdAndKindOrderByCreatedAtDesc(Long parentRunId, Enums.RunKind kind);
    }

    public interface TestRunMemberRepo extends JpaRepository<TestRunMember, Long> {
        List<TestRunMember> findByRunId(Long runId);
        List<TestRunMember> findByRunIdIn(Collection<Long> runIds);
        List<TestRunMember> findByUserId(Long userId);
        void deleteByRunIdInAndUserId(Collection<Long> runIds, Long userId);
        void deleteByRunId(Long runId);
    }

    public interface TestRunItemRepo extends JpaRepository<TestRunItem, Long> {
        List<TestRunItem> findByRunId(Long runId);
        List<TestRunItem> findByRunIdIn(Collection<Long> runIds);
        List<TestRunItem> findByAssigneeId(Long assigneeId);
        boolean existsByTestCaseId(Long testCaseId);
        List<TestRunItem> findByTestCaseIdIn(Collection<Long> testCaseIds);
        List<TestRunItem> findByAssigneeIdAndRunIdIn(Long assigneeId, Collection<Long> runIds);
        void deleteByRunId(Long runId);
        Optional<TestRunItem> findByRunIdAndTestCaseId(Long runId, Long testCaseId);
    }

    public interface DefectRepo extends JpaRepository<Defect, Long> {
        List<Defect> findByProjectIdOrderByCreatedAtDesc(Long projectId);
        List<Defect> findByRetestItemId(Long retestItemId);
        List<Defect> findByProjectIdAndAssigneeId(Long projectId, Long assigneeId);
        List<Defect> findByProjectIdInAndAssigneeIdIsNullAndStatusNot(Collection<Long> projectIds, Enums.DefectStatus status);
        List<Defect> findByRetestItemIdIn(Collection<Long> retestItemIds);
        List<Defect> findByRunItemIdInOrRetestItemIdIn(Collection<Long> runItemIds, Collection<Long> retestItemIds);
        boolean existsByRunIdOrRetestRunId(Long runId, Long retestRunId);

        @Query("select d from Defect d where d.assigneeId = :uid or d.reportedBy = :uid order by d.updatedAt desc")
        List<Defect> mine(@Param("uid") Long userId);

        @Query("select d.projectId, count(d) from Defect d where d.projectId in :ids and d.status <> com.portal.backend.domain.Enums.DefectStatus.CLOSED group by d.projectId")
        List<Object[]> openPerProject(@Param("ids") Collection<Long> ids);
    }

    public interface DefectEventRepo extends JpaRepository<DefectEvent, Long> {
        List<DefectEvent> findByDefectIdOrderByCreatedAtAsc(Long defectId);
    }

    public interface NotificationRepo extends JpaRepository<Notification, Long> {
        List<Notification> findTop40ByUserIdOrderByCreatedAtDesc(Long userId);
        long countByUserIdAndReadFalse(Long userId);
        List<Notification> findByUserIdAndReadFalse(Long userId);
    }

    public interface AttachmentRepo extends JpaRepository<Attachment, Long> {
        /** [id, name, historyId] rows: the list view, without loading image bytes. */
        @Query("select a.id, a.name, a.historyId from Attachment a where a.historyId in :ids order by a.id")
        List<Object[]> listByHistoryIds(@Param("ids") Collection<Long> historyIds);
        void deleteByItemIdIn(Collection<Long> itemIds);
    }

    public interface TestRunItemHistoryRepo extends JpaRepository<TestRunItemHistory, Long> {
        List<TestRunItemHistory> findByItemIdOrderByExecutedAtDesc(Long itemId);
        List<TestRunItemHistory> findByItemIdInOrderByExecutedAtDesc(Collection<Long> itemIds);
        void deleteByItemIdIn(Collection<Long> itemIds);
    }
}
