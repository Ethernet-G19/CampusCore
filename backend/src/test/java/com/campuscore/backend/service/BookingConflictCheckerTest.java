package com.campuscore.backend.service;

import com.campuscore.backend.enums.BookingStatus;
import com.campuscore.backend.exception.InvalidOperationException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

class BookingConflictCheckerTest {

    private final UUID facultyId = UUID.randomUUID();
    private final UUID facilityId = UUID.randomUUID();
    private final Instant start = Instant.parse("2026-11-27T10:00:00Z");
    private final BookingTimeRange requested = new BookingTimeRange(start, start.plusSeconds(3600));

    @ParameterizedTest
    @CsvSource({"PENDING,false", "APPROVED,true", "REJECTED,false", "CANCELLED,false"})
    void onlyApprovedOverlappingBookingsBlockAvailability(BookingStatus status, boolean expected) {
        BookingTimeRange existing = new BookingTimeRange(start.plusSeconds(900), start.plusSeconds(1800));
        assertEquals(expected, BookingConflictChecker.blocksAvailability(status, existing, requested));
    }

    @ParameterizedTest
    @CsvSource({"-3600,0", "3600,7200", "7200,10800"})
    void approvedAdjacentAndDisjointBookingsDoNotBlock(long startOffset, long endOffset) {
        BookingTimeRange existing = new BookingTimeRange(start.plusSeconds(startOffset), start.plusSeconds(endOffset));
        assertFalse(BookingConflictChecker.blocksAvailability(BookingStatus.APPROVED, existing, requested));
    }

    @Test
    void passesExactFacultyFacilityAndTimeScopeToLookup() {
        AtomicInteger calls = new AtomicInteger();
        BookingConflictChecker checker = new BookingConflictChecker((faculty, facility, range) -> {
            calls.incrementAndGet();
            assertEquals(facultyId, faculty);
            assertEquals(facilityId, facility);
            assertEquals(requested, range);
            return false;
        });
        assertDoesNotThrow(() -> checker.requireNoApprovedOverlap(facultyId, facilityId, requested));
        assertEquals(1, calls.get());
    }

    @Test
    void realOverlapBecomesSafeDomainConflict() {
        BookingConflictChecker checker = new BookingConflictChecker((faculty, facility, range) -> true);
        InvalidOperationException conflict = assertThrows(InvalidOperationException.class,
                () -> checker.requireNoApprovedOverlap(facultyId, facilityId, requested));
        assertEquals("The facility already has an approved booking in this time range", conflict.getMessage());
    }

    @Test
    void invalidScopeCannotTriggerLookup() {
        AtomicInteger calls = new AtomicInteger();
        BookingConflictChecker checker = new BookingConflictChecker((faculty, facility, range) -> {
            calls.incrementAndGet();
            return false;
        });
        assertThrows(IllegalArgumentException.class, () -> checker.requireNoApprovedOverlap(null, facilityId, requested));
        assertThrows(IllegalArgumentException.class, () -> checker.requireNoApprovedOverlap(facultyId, null, requested));
        assertThrows(IllegalArgumentException.class, () -> checker.requireNoApprovedOverlap(facultyId, facilityId, null));
        assertEquals(0, calls.get());
    }

    @Test
    void lookupFailureIsPropagatedRatherThanTreatedAsAvailabilityOrOverlap() {
        IllegalStateException failure = new IllegalStateException("Lookup unavailable");
        BookingConflictChecker checker = new BookingConflictChecker((faculty, facility, range) -> { throw failure; });
        assertSame(failure, assertThrows(IllegalStateException.class,
                () -> checker.requireNoApprovedOverlap(facultyId, facilityId, requested)));
    }

    @Test
    void rejectsIncompleteAvailabilityInputs() {
        assertThrows(NullPointerException.class,
                () -> BookingConflictChecker.blocksAvailability(null, requested, requested));
        assertThrows(NullPointerException.class,
                () -> BookingConflictChecker.blocksAvailability(BookingStatus.APPROVED, null, requested));
        assertThrows(NullPointerException.class,
                () -> BookingConflictChecker.blocksAvailability(BookingStatus.APPROVED, requested, null));
    }
}
