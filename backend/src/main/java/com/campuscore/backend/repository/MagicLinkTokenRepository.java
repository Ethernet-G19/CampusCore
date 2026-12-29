package com.campuscore.backend.repository;

import com.campuscore.backend.entity.MagicLinkToken;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface MagicLinkTokenRepository extends JpaRepository<MagicLinkToken, UUID> {

    @Query(value = "SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(lower(trim(:email)), 0))", nativeQuery = true)
    int lockInvitationEmail(@Param("email") String email);

    @Query("SELECT t.email FROM MagicLinkToken t WHERE t.tokenHash = :hash")
    Optional<String> findEmailByTokenHash(@Param("hash") String hash);

    Optional<MagicLinkToken> findByTokenHash(String tokenHash);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT t FROM MagicLinkToken t WHERE t.tokenHash = :tokenHash")
    Optional<MagicLinkToken> findForRedemptionByTokenHash(@Param("tokenHash") String tokenHash);

    boolean existsByEmailIgnoreCaseAndIsUsedFalseAndExpiresAtAfter(String email, Instant now);

    boolean existsByEmailIgnoreCaseAndFaculty_IdAndIsUsedFalseAndExpiresAtAfter(
            String email, UUID facultyId, Instant now);

    boolean existsByEmailIgnoreCaseAndBatch_IdAndIsUsedFalseAndExpiresAtAfter(
            String email, UUID batchId, Instant now);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @EntityGraph(attributePaths = {"faculty", "batch", "batch.degree", "batch.degree.faculty"})
    Optional<MagicLinkToken> findFirstByEmailIgnoreCaseAndIsUsedFalseAndExpiresAtAfterOrderByCreatedAtDesc(
            String email, Instant now);

    @Modifying
    @Transactional
    @Query("UPDATE MagicLinkToken t SET t.isUsed = true "
            + "WHERE LOWER(t.email) = LOWER(:email) AND t.isUsed = false AND t.expiresAt <= :now")
    int markExpiredInvitationsUsed(@Param("email") String email, @Param("now") Instant now);

    @EntityGraph(attributePaths = {"faculty", "batch", "batch.degree", "batch.degree.faculty"})
    List<MagicLinkToken> findByIsUsedFalseAndExpiresAtAfterOrderByCreatedAtDesc(Instant now);

    @EntityGraph(attributePaths = {"faculty", "batch", "batch.degree", "batch.degree.faculty"})
    List<MagicLinkToken> findByFaculty_IdAndIsUsedFalseAndExpiresAtAfterOrderByCreatedAtDesc(
            UUID facultyId, Instant now);

    @EntityGraph(attributePaths = {"faculty", "batch", "batch.degree", "batch.degree.faculty"})
    List<MagicLinkToken> findByBatch_Degree_IdAndIsUsedFalseAndExpiresAtAfterOrderByCreatedAtDesc(
            UUID degreeId, Instant now);

    @EntityGraph(attributePaths = {"faculty", "batch", "batch.degree", "batch.degree.faculty"})
    List<MagicLinkToken> findByBatch_IdAndIsUsedFalseAndExpiresAtAfterOrderByCreatedAtDesc(
            UUID batchId, Instant now);

    default Optional<MagicLinkToken> findByToken(String rawToken) {
        return findByTokenHash(com.campuscore.backend.util.SecurityUtils.hashToken(rawToken));
    }
}
