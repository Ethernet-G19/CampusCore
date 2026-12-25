package com.campuscore.backend.repository;

import com.campuscore.backend.entity.UserBusySlot;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface UserBusySlotRepository extends JpaRepository<UserBusySlot, UUID> {

    List<UserBusySlot> findByUser_IdOrderByDayOfWeekAscStartTimeAsc(UUID userId);

    Optional<UserBusySlot> findByIdAndUser_Id(UUID id, UUID userId);

    @Query("""
            SELECT COUNT(DISTINCT u.id)
            FROM User u
            WHERE u.batch.id = :batchId
              AND u.isActivated = true
            """)
    long countActiveParticipantsInBatch(@Param("batchId") UUID batchId);

    @Query("""
            SELECT COUNT(DISTINCT s.user.id)
            FROM UserBusySlot s
            JOIN s.user u
            WHERE u.batch.id = :batchId
              AND u.isActivated = true
              AND s.isActive = true
            """)
    long countActiveContributorsInBatch(@Param("batchId") UUID batchId);

    @Query("""
            SELECT s FROM UserBusySlot s
            JOIN FETCH s.user u
            JOIN SlotMatcherConsent c ON c.userId = u.id
            WHERE u.batch.id = :batchId
              AND u.isActivated = true
              AND c.consented = true
              AND s.isActive = true
            """)
    List<UserBusySlot> findActiveSlotsForBatch(@Param("batchId") UUID batchId);
}