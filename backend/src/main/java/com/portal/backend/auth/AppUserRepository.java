package com.portal.backend.auth;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface AppUserRepository extends JpaRepository<AppUser, Long> {
    Optional<AppUser> findByEmailIgnoreCase(String email);
    boolean existsByEmailIgnoreCase(String email);
    boolean existsByRole(Role role);
    List<AppUser> findAllByOrderByCreatedAtDesc();

    /** Whether anything they created, edited or tested would lose its author if the account were deleted. */
    @Query(value = """
            select exists (select 1 from projects where created_by = :id)
                or exists (select 1 from test_cases where created_by = :id)
                or exists (select 1 from test_case_versions where created_by = :id)
                or exists (select 1 from test_case_changes where user_id = :id)
                or exists (select 1 from test_runs where created_by = :id)
                or exists (select 1 from test_run_items where executed_by = :id)
                or exists (select 1 from test_run_item_history where executed_by = :id)
                or exists (select 1 from run_item_attachments where uploaded_by = :id)""", nativeQuery = true)
    boolean hasHistory(@Param("id") Long id);
}
