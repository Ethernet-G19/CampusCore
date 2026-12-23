package com.campuscore.backend.service;

import com.campuscore.backend.enums.BookingStatus;
import com.campuscore.backend.exception.InvalidOperationException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.security.access.AccessDeniedException;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.UUID;
import java.util.stream.Stream;

import static com.campuscore.backend.enums.BookingStatus.*;
import static org.junit.jupiter.api.Assertions.*;

class BookingRulesTest {

    private static final Instant NOW = Instant.parse("2026-11-26T10:00:00Z");
    private final BookingRules rules = new BookingRules(Clock.fixed(NOW, ZoneOffset.UTC));
    private final UUID requesterId = UUID.randomUUID();

    @Test
    void acceptsStrictlyFutureRangeWithoutChangingInstants() {
        BookingTimeRange range = rules.requireFutureRange(NOW.plusNanos(1), NOW.plusSeconds(3600));
        assertEquals(NOW.plusNanos(1), range.startTime());
        assertEquals(NOW.plusSeconds(3600), range.endTime());
    }

    @ParameterizedTest
    @CsvSource({"-60,60", "0,60", "60,60", "120,60", "-120,-60"})
    void rejectsPastPresentAndNonpositiveRanges(long startOffset, long endOffset) {
        assertThrows(IllegalArgumentException.class,
                () -> rules.requireFutureRange(NOW.plusSeconds(startOffset), NOW.plusSeconds(endOffset)));
    }

    @Test
    void rejectsMissingTimeFields() {
        assertThrows(IllegalArgumentException.class, () -> rules.requireFutureRange(null, NOW.plusSeconds(60)));
        assertThrows(IllegalArgumentException.class, () -> rules.requireFutureRange(NOW.plusSeconds(60), null));
    }

    @Test
    void serviceRecheckRejectsRangeThatHasExpiredSinceInputValidation() {
        Instant start = NOW.plusSeconds(60);
        Instant end = NOW.plusSeconds(3600);
        assertDoesNotThrow(() -> rules.requireFutureRange(start, end));
        BookingRules later = new BookingRules(Clock.fixed(start, ZoneOffset.UTC));
        assertThrows(IllegalArgumentException.class, () -> later.requireFutureRange(start, end));
    }

    @Test
    void clockZoneDoesNotChangeEligibilityAtTheSameInstant() {
        BookingRules local = new BookingRules(Clock.fixed(NOW, ZoneId.of("Asia/Colombo")));
        assertEquals(rules.requireFutureRange(NOW.plusSeconds(1), NOW.plusSeconds(3600)),
                local.requireFutureRange(NOW.plusSeconds(1), NOW.plusSeconds(3600)));
        assertThrows(IllegalArgumentException.class, () -> local.requireFutureRange(NOW, NOW.plusSeconds(60)));
    }

    @ParameterizedTest
    @MethodSource("transitions")
    void enforcesEveryStatusPair(BookingStatus current, BookingStatus next, boolean allowed) {
        assertEquals(allowed, BookingRules.isAllowedTransition(current, next));
        if (allowed) {
            assertDoesNotThrow(() -> rules.requireTransition(current, next));
        } else {
            assertThrows(InvalidOperationException.class, () -> rules.requireTransition(current, next));
        }
    }

    static Stream<Arguments> transitions() {
        return Stream.of(
                Arguments.of(PENDING, PENDING, false), Arguments.of(PENDING, APPROVED, true),
                Arguments.of(PENDING, REJECTED, true), Arguments.of(PENDING, CANCELLED, true),
                Arguments.of(APPROVED, PENDING, false), Arguments.of(APPROVED, APPROVED, false),
                Arguments.of(APPROVED, REJECTED, false), Arguments.of(APPROVED, CANCELLED, true),
                Arguments.of(REJECTED, PENDING, false), Arguments.of(REJECTED, APPROVED, false),
                Arguments.of(REJECTED, REJECTED, false), Arguments.of(REJECTED, CANCELLED, false),
                Arguments.of(CANCELLED, PENDING, false), Arguments.of(CANCELLED, APPROVED, false),
                Arguments.of(CANCELLED, REJECTED, false), Arguments.of(CANCELLED, CANCELLED, false));
    }

    @Test
    void missingStatusesNeverPermitATransition() {
        assertFalse(BookingRules.isAllowedTransition(null, APPROVED));
        assertFalse(BookingRules.isAllowedTransition(PENDING, null));
        assertFalse(BookingRules.isAllowedTransition(null, null));
        assertThrows(InvalidOperationException.class, () -> rules.requireTransition(null, APPROVED));
        assertThrows(InvalidOperationException.class, () -> rules.requireTransition(PENDING, null));
    }

    @ParameterizedTest
    @EnumSource(value = BookingStatus.class, names = {"PENDING", "APPROVED"})
    void requesterMayCancelFuturePendingOrApprovedBooking(BookingStatus status) {
        assertDoesNotThrow(() -> rules.requireCancellationEligible(requesterId, requesterId, status, NOW.plusNanos(1)));
    }

    @ParameterizedTest
    @EnumSource(BookingStatus.class)
    void anotherAccountCannotCancelRegardlessOfStatus(BookingStatus status) {
        assertThrows(AccessDeniedException.class, () -> rules.requireCancellationEligible(
                UUID.randomUUID(), requesterId, status, NOW.plusSeconds(60)));
    }

    @Test
    void missingActorOrRequesterFailsClosedIncludingTwoNullIds() {
        assertThrows(AccessDeniedException.class,
                () -> rules.requireCancellationEligible(null, requesterId, PENDING, NOW.plusSeconds(60)));
        assertThrows(AccessDeniedException.class,
                () -> rules.requireCancellationEligible(requesterId, null, PENDING, NOW.plusSeconds(60)));
        assertThrows(AccessDeniedException.class,
                () -> rules.requireCancellationEligible(null, null, PENDING, NOW.plusSeconds(60)));
    }

    @ParameterizedTest
    @EnumSource(value = BookingStatus.class, names = {"REJECTED", "CANCELLED"})
    void terminalBookingsCannotBeCancelledAgain(BookingStatus status) {
        assertThrows(InvalidOperationException.class,
                () -> rules.requireCancellationEligible(requesterId, requesterId, status, NOW.plusSeconds(60)));
    }

    @ParameterizedTest
    @ValueSource(longs = {-3600, -1, 0})
    void cancellationClosesAtStartTime(long offset) {
        for (BookingStatus status : new BookingStatus[]{PENDING, APPROVED}) {
            assertThrows(InvalidOperationException.class,
                    () -> rules.requireCancellationEligible(requesterId, requesterId, status, NOW.plusSeconds(offset)));
        }
    }

    @Test
    void cancellationRequiresKnownStatusAndStartTime() {
        assertThrows(InvalidOperationException.class,
                () -> rules.requireCancellationEligible(requesterId, requesterId, null, NOW.plusSeconds(60)));
        assertThrows(IllegalArgumentException.class,
                () -> rules.requireCancellationEligible(requesterId, requesterId, PENDING, null));
    }
}
