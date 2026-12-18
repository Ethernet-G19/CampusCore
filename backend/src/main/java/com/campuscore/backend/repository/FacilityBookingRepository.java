package com.campuscore.backend.repository;

import com.campuscore.backend.entity.FacilityBooking;
import com.campuscore.backend.enums.BookingStatus;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.jpa.repository.Lock;
import jakarta.persistence.LockModeType;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface FacilityBookingRepository extends JpaRepository<FacilityBooking, UUID> {

    @EntityGraph(attributePaths = {"facility", "facility.faculty", "requester", "reviewer"})
    List<FacilityBooking> findByRequester_IdAndFacility_Faculty_IdOrderByCreatedAtDescIdDesc(UUID requesterId, UUID facultyId);

    @EntityGraph(attributePaths = {"facility", "facility.faculty", "requester", "reviewer"})
    List<FacilityBooking> findByStatusOrderByCreatedAtAscIdAsc(BookingStatus status);

    @EntityGraph(attributePaths = {"facility", "facility.faculty", "requester", "reviewer"})
    @Query("""
            select b from FacilityBooking b
            where b.status = com.campuscore.backend.enums.BookingStatus.PENDING
              and b.facility.faculty.id = :facultyId and b.requester.id <> :actorId
            order by b.createdAt, b.id
            """)
    List<FacilityBooking> findPendingForOtherRequesters(@Param("facultyId") UUID facultyId, @Param("actorId") UUID actorId);

    // Scalar lookup avoids caching a stale managed booking before the facility lock is acquired.
    @Query("select b.facility.id from FacilityBooking b where b.id = :id")
    Optional<UUID> findFacilityIdByBookingId(@Param("id") UUID id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select b from FacilityBooking b where b.id = :id")
    Optional<FacilityBooking> findForUpdate(@Param("id") UUID id);

    @EntityGraph(attributePaths = {"facility", "facility.faculty", "requester", "reviewer"})
    List<FacilityBooking> findByRequester_IdOrderByCreatedAtDescIdDesc(UUID requesterId);

    @EntityGraph(attributePaths = {"facility", "facility.faculty", "requester", "reviewer"})
    List<FacilityBooking> findByStatusAndFacility_Faculty_IdOrderByCreatedAtAscIdAsc(
            BookingStatus status, UUID facultyId);

    @EntityGraph(attributePaths = {"facility", "facility.faculty", "requester", "reviewer"})
    Optional<FacilityBooking> findByIdAndRequester_Id(UUID id, UUID requesterId);

    @EntityGraph(attributePaths = {"facility", "facility.faculty", "requester", "reviewer"})
    Optional<FacilityBooking> findByIdAndFacility_Faculty_Id(UUID id, UUID facultyId);

    /**
     * Half-open [start, end) semantics: adjacent bookings do not conflict.
     * Only approved records reserve availability. This query alone is not a concurrency guarantee;
     * approval also needs the facility lock and the coordinator-approved PostgreSQL constraint.
     */
    @Query("""
            select b from FacilityBooking b
            where b.facility.id = :facilityId and b.facility.faculty.id = :facultyId
              and b.status = com.campuscore.backend.enums.BookingStatus.APPROVED
              and b.startTime < :endTime and b.endTime > :startTime
            order by b.startTime, b.id
            """)
    List<FacilityBooking> findApprovedOverlaps(@Param("facilityId") UUID facilityId,
                                             @Param("facultyId") UUID facultyId,
                                             @Param("startTime") Instant startTime,
                                             @Param("endTime") Instant endTime);
}
