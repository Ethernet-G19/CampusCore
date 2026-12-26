package com.campuscore.backend.repository;

import com.campuscore.backend.entity.SlotMatcherConsent;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;
import java.util.UUID;

public interface SlotMatcherConsentRepository extends JpaRepository<SlotMatcherConsent, UUID> {

    Optional<SlotMatcherConsent> findByUserId(UUID userId);

    @Query("""
            SELECT COUNT(DISTINCT c.userId)
            FROM SlotMatcherConsent c
            JOIN c.user u
            WHERE u.batch.id = :batchId
              AND u.isActivated = true
              AND c.consented = true
            """)
    long countConsentedParticipantsInBatch(@Param("batchId") UUID batchId);

    @Query(value = """
            INSERT INTO slot_matcher_consents (user_id, consented, updated_at)
            VALUES (:userId, :consented, clock_timestamp())
            ON CONFLICT (user_id)
            DO UPDATE SET consented = EXCLUDED.consented, updated_at = clock_timestamp()
            RETURNING to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
            """, nativeQuery = true)
    String upsertConsent(@Param("userId") UUID userId, @Param("consented") boolean consented);
}
