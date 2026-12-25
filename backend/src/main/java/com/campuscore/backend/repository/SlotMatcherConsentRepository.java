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
}
