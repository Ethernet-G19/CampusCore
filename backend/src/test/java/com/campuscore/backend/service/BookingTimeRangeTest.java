package com.campuscore.backend.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.time.Instant;
import java.time.OffsetDateTime;

import static org.junit.jupiter.api.Assertions.*;

class BookingTimeRangeTest {

    private static final Instant START = Instant.parse("2026-11-27T10:00:00Z");
    private final BookingTimeRange requested = new BookingTimeRange(START, START.plusSeconds(3600));

    @ParameterizedTest
    @CsvSource({"0,3600,true", "900,1800,true", "-900,4500,true", "-1800,1800,true",
            "1800,5400,true", "0,1800,true", "1800,3600,true", "-3600,0,false",
            "3600,7200,false", "-7200,-3600,false", "7200,10800,false"})
    void detectsSymmetricHalfOpenOverlap(long startOffset, long endOffset, boolean expected) {
        BookingTimeRange existing = new BookingTimeRange(START.plusSeconds(startOffset), START.plusSeconds(endOffset));
        assertEquals(expected, requested.overlaps(existing));
        assertEquals(expected, existing.overlaps(requested));
    }

    @Test
    void rejectsMissingEndpoints() {
        assertThrows(IllegalArgumentException.class, () -> new BookingTimeRange(null, START));
        assertThrows(IllegalArgumentException.class, () -> new BookingTimeRange(START, null));
        assertThrows(IllegalArgumentException.class, () -> new BookingTimeRange(null, null));
    }

    @ParameterizedTest
    @CsvSource({"0,0", "3600,0"})
    void rejectsZeroAndNegativeDurations(long startOffset, long endOffset) {
        assertThrows(IllegalArgumentException.class,
                () -> new BookingTimeRange(START.plusSeconds(startOffset), START.plusSeconds(endOffset)));
    }

    @Test
    void comparesAbsoluteInstantsAcrossOffsetAndDateBoundaries() {
        Instant localStart = OffsetDateTime.parse("2026-11-28T00:00:00+05:30").toInstant();
        BookingTimeRange local = new BookingTimeRange(localStart, localStart.plusSeconds(3600));
        BookingTimeRange utc = new BookingTimeRange(Instant.parse("2026-11-27T18:45:00Z"),
                Instant.parse("2026-11-27T19:00:00Z"));
        assertTrue(local.overlaps(utc));
        assertEquals(Instant.parse("2026-11-27T18:30:00Z"), local.startTime());
    }

    @Test
    void canRepresentHistoricalAvailabilityWithoutRevalidatingAgainstWallClock() {
        assertDoesNotThrow(() -> new BookingTimeRange(Instant.EPOCH, Instant.EPOCH.plusSeconds(60)));
    }
}
