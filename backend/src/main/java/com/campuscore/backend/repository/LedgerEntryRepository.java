package com.campuscore.backend.repository;

import com.campuscore.backend.entity.LedgerEntry;
import com.campuscore.backend.enums.LedgerTransactionType;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Optional;
import java.util.List;
import java.util.UUID;

@Repository
public interface LedgerEntryRepository extends JpaRepository<LedgerEntry, UUID> {

    @Query("""
            SELECT reversal.reversesEntry.id FROM LedgerEntry reversal
            WHERE reversal.reversesEntry.id IN :entryIds
              AND reversal.scope = :scope AND reversal.faculty.id = :facultyId
              AND ((:batchId IS NULL AND reversal.batch IS NULL) OR reversal.batch.id = :batchId)
            """)
    List<UUID> findReversedEntryIds(@Param("entryIds") List<UUID> entryIds,
            @Param("scope") com.campuscore.backend.enums.LedgerScope scope,
            @Param("facultyId") UUID facultyId, @Param("batchId") UUID batchId);

    // Faculty and batch ledgers are separate: faculty totals exclude batch entries.
    @Query("""
            SELECT e FROM LedgerEntry e
            WHERE e.scope = com.campuscore.backend.enums.LedgerScope.FACULTY
              AND e.faculty.id = :facultyId AND e.batch IS NULL
              AND (:type IS NULL OR e.type = :type)
              AND (:category IS NULL OR e.category = :category)
              AND e.transactionDate >= COALESCE(:startDate, e.transactionDate)
              AND e.transactionDate <= COALESCE(:endDate, e.transactionDate)
            """)
    Page<LedgerEntry> findFacultyEntries(@Param("facultyId") UUID facultyId,
            @Param("type") LedgerTransactionType type, @Param("category") String category,
            @Param("startDate") LocalDate startDate, @Param("endDate") LocalDate endDate,
            Pageable pageable);

    @Query("""
            SELECT e FROM LedgerEntry e
            WHERE e.scope = com.campuscore.backend.enums.LedgerScope.BATCH
              AND e.faculty.id = :facultyId AND e.batch.id = :batchId
              AND (:type IS NULL OR e.type = :type)
              AND (:category IS NULL OR e.category = :category)
              AND e.transactionDate >= COALESCE(:startDate, e.transactionDate)
              AND e.transactionDate <= COALESCE(:endDate, e.transactionDate)
            """)
    Page<LedgerEntry> findBatchEntries(@Param("facultyId") UUID facultyId, @Param("batchId") UUID batchId,
            @Param("type") LedgerTransactionType type, @Param("category") String category,
            @Param("startDate") LocalDate startDate, @Param("endDate") LocalDate endDate,
            Pageable pageable);

    @Query("""
            SELECT COALESCE(SUM(e.amount), 0) FROM LedgerEntry e
            WHERE e.scope = com.campuscore.backend.enums.LedgerScope.FACULTY
              AND e.faculty.id = :facultyId AND e.batch IS NULL AND e.type = :type
            """)
    BigDecimal sumFacultyEntriesByType(@Param("facultyId") UUID facultyId,
            @Param("type") LedgerTransactionType type);

    @Query("""
            SELECT COALESCE(SUM(e.amount), 0) FROM LedgerEntry e
            WHERE e.scope = com.campuscore.backend.enums.LedgerScope.BATCH
              AND e.faculty.id = :facultyId AND e.batch.id = :batchId AND e.type = :type
            """)
    BigDecimal sumBatchEntriesByType(@Param("facultyId") UUID facultyId, @Param("batchId") UUID batchId,
            @Param("type") LedgerTransactionType type);

    Optional<LedgerEntry> findReceiptByIdAndScopeAndFaculty_IdAndBatchIsNull(
            UUID id, com.campuscore.backend.enums.LedgerScope scope, UUID facultyId);

    Optional<LedgerEntry> findReceiptByIdAndScopeAndFaculty_IdAndBatch_Id(
            UUID id, com.campuscore.backend.enums.LedgerScope scope, UUID facultyId, UUID batchId);
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<LedgerEntry> findByIdAndScopeAndFaculty_IdAndBatchIsNull(
            UUID id, com.campuscore.backend.enums.LedgerScope scope, UUID facultyId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<LedgerEntry> findByIdAndScopeAndFaculty_IdAndBatch_Id(
            UUID id, com.campuscore.backend.enums.LedgerScope scope, UUID facultyId, UUID batchId);

    Optional<LedgerEntry> findByReversesEntry_IdAndScopeAndFaculty_IdAndBatchIsNull(
            UUID originalId, com.campuscore.backend.enums.LedgerScope scope, UUID facultyId);

    Optional<LedgerEntry> findByReversesEntry_IdAndScopeAndFaculty_IdAndBatch_Id(
            UUID originalId, com.campuscore.backend.enums.LedgerScope scope, UUID facultyId, UUID batchId);
}
