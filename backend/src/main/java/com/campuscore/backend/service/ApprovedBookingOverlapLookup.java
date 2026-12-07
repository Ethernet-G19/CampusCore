package com.campuscore.backend.service;

import java.util.UUID;

/**
 * Persistence port implemented by RepositoryApprovedBookingOverlapLookup. Both faculty and facility
 * must match, only APPROVED bookings block, and intervals use [startTime, endTime) semantics.
 * The caller must authorize the scope; a successful lookup is not an authorization decision.
 */
@FunctionalInterface
public interface ApprovedBookingOverlapLookup {

    boolean existsApprovedOverlap(UUID facultyId, UUID facilityId, BookingTimeRange requestedRange);
}
