package com.campuscore.backend.repository;

import com.campuscore.backend.entity.Notice;
import com.campuscore.backend.enums.NoticeCategory;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface NoticeRepository extends JpaRepository<Notice, UUID> {

    /** Removes one notice row (its poll must already be gone). */
    @Modifying(flushAutomatically = true)
    @Query("DELETE FROM Notice n WHERE n.id = :id")
    int deleteNoticeRow(@Param("id") UUID id);

    @EntityGraph(attributePaths = {"author", "faculty"})
    List<Notice> findAllByOrderByCreatedAtDesc();

    @EntityGraph(attributePaths = {"author", "faculty"})
    List<Notice> findByCategoryOrderByCreatedAtDesc(NoticeCategory category);

    // GENERAL and FACULTY audiences only: batch-scoped notices must never match here.
    @EntityGraph(attributePaths = {"author", "faculty"})
    @Query("""
            SELECT n FROM Notice n
            WHERE n.audience IN (com.campuscore.backend.enums.NoticeAudience.GENERAL,
                                 com.campuscore.backend.enums.NoticeAudience.FACULTY)
              AND (n.faculty IS NULL OR n.faculty.id = :facultyId)
            ORDER BY n.createdAt DESC
            """)
    List<Notice> findByFacultyIsNullOrFaculty_IdOrderByCreatedAtDesc(@Param("facultyId") UUID facultyId);

    // GENERAL and FACULTY audiences only, for one category.
    @EntityGraph(attributePaths = {"author", "faculty"})
    @Query("""
            SELECT n FROM Notice n
            WHERE n.audience IN (com.campuscore.backend.enums.NoticeAudience.GENERAL,
                                 com.campuscore.backend.enums.NoticeAudience.FACULTY)
              AND ((n.category = :generalCategory AND n.faculty IS NULL)
                   OR (n.category = :facultyCategory AND n.faculty.id = :facultyId))
            ORDER BY n.createdAt DESC
            """)
    List<Notice> findByCategoryAndFacultyIsNullOrCategoryAndFaculty_IdOrderByCreatedAtDesc(
            @Param("generalCategory") NoticeCategory generalCategory,
            @Param("facultyCategory") NoticeCategory facultyCategory,
            @Param("facultyId") UUID facultyId);

    // For users who belong to a batch: GENERAL, own FACULTY, own cohort (BATCH), own batch (DEGREE_BATCH).
    @EntityGraph(attributePaths = {"author", "faculty"})
    @Query("""
            SELECT n FROM Notice n
            WHERE n.audience = com.campuscore.backend.enums.NoticeAudience.GENERAL
               OR (n.audience = com.campuscore.backend.enums.NoticeAudience.FACULTY
                   AND n.faculty.id = :facultyId)
               OR (n.audience = com.campuscore.backend.enums.NoticeAudience.BATCH
                   AND n.faculty.id = :facultyId AND n.batchNumber = :batchNumber)
               OR (n.audience = com.campuscore.backend.enums.NoticeAudience.DEGREE_BATCH
    AND n.faculty.id = :facultyId AND (n.batch.id = :batchId
         OR (:mainRep = true AND n.faculty.id = :facultyId
             AND n.batch.id IN (SELECT b.id FROM Batch b WHERE b.batchNumber = :batchNumber))))
            ORDER BY n.createdAt DESC
            """)
    List<Notice> findVisibleToBatchMember(@Param("facultyId") UUID facultyId,
                                          @Param("batchNumber") String batchNumber,
                                          @Param("batchId") UUID batchId,
                                          @Param("mainRep") boolean mainRep);

    @EntityGraph(attributePaths = {"author", "faculty"})
    @Query("""
            SELECT n FROM Notice n
            WHERE n.category = :category
              AND (n.audience = com.campuscore.backend.enums.NoticeAudience.GENERAL
               OR (n.audience = com.campuscore.backend.enums.NoticeAudience.FACULTY
                   AND n.faculty.id = :facultyId)
               OR (n.audience = com.campuscore.backend.enums.NoticeAudience.BATCH
                   AND n.faculty.id = :facultyId AND n.batchNumber = :batchNumber)
               OR (n.audience = com.campuscore.backend.enums.NoticeAudience.DEGREE_BATCH
    AND n.faculty.id = :facultyId AND (n.batch.id = :batchId
         OR (:mainRep = true AND n.faculty.id = :facultyId
             AND n.batch.id IN (SELECT b.id FROM Batch b WHERE b.batchNumber = :batchNumber)))))
            ORDER BY n.createdAt DESC
            """)
    List<Notice> findVisibleToBatchMemberByCategory(@Param("category") NoticeCategory category,
                                                @Param("facultyId") UUID facultyId,
                                                @Param("batchNumber") String batchNumber,
                                                @Param("batchId") UUID batchId,
                                                @Param("mainRep") boolean mainRep);
}