package com.campuscore.backend.service;

import com.campuscore.backend.enums.BookingStatus;
import com.campuscore.backend.exception.InvalidOperationException;

import java.util.Objects;
import java.util.UUID;

/**
 * Availability precheck only. Approval code must run the check under a facility-row lock
 * and rely on the approved PostgreSQL exclusion constraint for the database-wide guarantee.
 * This class neither authorizes a review nor performs an approval or persistence write.
 */
public final class BookingConflictChecker {

    private final ApprovedBookingOverlapLookup lookup;

    public BookingConflictChecker(ApprovedBookingOverlapLookup lookup) {
        this.lookup = Objects.requireNonNull(lookup, "Approved booking overlap lookup is required");
    }

    public void requireNoApprovedOverlap(UUID facultyId, UUID facilityId, BookingTimeRange requestedRange) {
        if (facultyId == null || facilityId == null || requestedRange == null) {
            throw new IllegalArgumentException("Faculty, facility and booking time range are required");
        }
        if (lookup.existsApprovedOverlap(facultyId, facilityId, requestedRange)) {
            throw new InvalidOperationException("The facility already has an approved booking in this time range");
        }
    }

    /** Pure predicate for adapters that filter candidate bookings in memory. */
    public static boolean blocksAvailability(BookingStatus existingStatus, BookingTimeRange existingRange,
                                             BookingTimeRange requestedRange) {
        Objects.requireNonNull(existingStatus, "Booking status is required");
        Objects.requireNonNull(existingRange, "Existing time range is required");
        Objects.requireNonNull(requestedRange, "Requested time range is required");
        return existingStatus == BookingStatus.APPROVED && existingRange.overlaps(requestedRange);
    }
}
