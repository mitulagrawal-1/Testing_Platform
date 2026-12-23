package com.portal.backend.domain;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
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
        void deleteByUserId(Long userId);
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
        List<TestRun> findByStatusNot(Enums.RunStatus status);
        List<TestRun> findByIdIn(Collection<Long> ids);
        List<TestRun> findByProjectIdIn(Collection<Long> projectIds);
    }

    public interface TestRunMemberRepo extends JpaRepository<TestRunMember, Long> {
        List<TestRunMember> findByRunId(Long runId);
        List<TestRunMember> findByRunIdIn(Collection<Long> runIds);
        List<TestRunMember> findByUserId(Long userId);
        void deleteByUserId(Long userId);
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
    }

    public interface AttachmentRepo extends JpaRepository<Attachment, Long> {
        /** [id, name, historyId, contentType] rows: the list view, without loading file bytes. */
        @Query("select a.id, a.name, a.historyId, a.contentType from Attachment a where a.historyId in :ids order by a.id")
        List<Object[]> listByHistoryIds(@Param("ids") Collection<Long> historyIds);
        long countByHistoryId(Long historyId);
        /** [itemId, contentType, size] of one attachment, without loading its bytes. */
        @Query(value = "select item_id, content_type, octet_length(data) from run_item_attachments where id = :id", nativeQuery = true)
        List<Object[]> describe(@Param("id") Long id);
        /** Part of a file; {@code from} counts from 1. */
        @Query(value = "select substring(data from :from for :len) from run_item_attachments where id = :id", nativeQuery = true)
        byte[] chunk(@Param("id") Long id, @Param("from") int from, @Param("len") int len);
        /** One delete statement: a derived delete would first load every video into memory. */
        @Modifying
        @Query("delete from Attachment a where a.itemId in :ids")
        void deleteByItemIdIn(@Param("ids") Collection<Long> itemIds);
    }

    public interface TestRunItemHistoryRepo extends JpaRepository<TestRunItemHistory, Long> {
        List<TestRunItemHistory> findByItemIdOrderByExecutedAtDesc(Long itemId);
        List<TestRunItemHistory> findByItemIdInOrderByExecutedAtDesc(Collection<Long> itemIds);
        void deleteByItemIdIn(Collection<Long> itemIds);
    }
}
