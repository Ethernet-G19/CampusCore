package com.campuscore.backend.service;

import com.campuscore.backend.enums.BookingStatus;
import com.campuscore.backend.exception.InvalidOperationException;
import org.springframework.security.access.AccessDeniedException;

import java.time.Clock;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/**
 * Role-independent preconditions only: no mutation, persistence or approval authorization.
 * Services must separately enforce live role/faculty scope and transaction safety.
 */
public final class BookingRules {

    private final Clock clock;

    public BookingRules(Clock clock) {
        this.clock = Objects.requireNonNull(clock, "Clock is required");
    }

    /** Recheck at the service boundary; DTO validation may have happened earlier. */
    public BookingTimeRange requireFutureRange(Instant startTime, Instant endTime) {
        BookingTimeRange range = new BookingTimeRange(startTime, endTime);
        requireFutureStart(range.startTime());
        return range;
    }

    public static boolean isAllowedTransition(BookingStatus current, BookingStatus next) {
        if (current == null || next == null) {
            return false;
        }
        return switch (current) {
            case PENDING -> next == BookingStatus.APPROVED || next == BookingStatus.REJECTED
                    || next == BookingStatus.CANCELLED;
            case APPROVED -> next == BookingStatus.CANCELLED;
            case REJECTED, CANCELLED -> false;
        };
    }

    /** Valid workflow shape does not establish a caller's permission to perform it. */
    public void requireTransition(BookingStatus current, BookingStatus next) {
        if (!isAllowedTransition(current, next)) {
            throw new InvalidOperationException("Booking status transition is not allowed");
        }
    }

    /** IDs must come from the authenticated account and persisted booking, respectively. */
    public void requireCancellationEligible(UUID actorId, UUID requesterId,
                                            BookingStatus current, Instant startTime) {
        if (actorId == null || requesterId == null || !actorId.equals(requesterId)) {
            throw new AccessDeniedException("Only the requester can cancel this booking");
        }
        requireTransition(current, BookingStatus.CANCELLED);
        if (startTime == null) {
            throw new IllegalArgumentException("Start time is required");
        }
        if (!startTime.isAfter(clock.instant())) {
            throw new InvalidOperationException("Bookings cannot be cancelled once they have started");
        }
    }

    private void requireFutureStart(Instant startTime) {
        if (!startTime.isAfter(clock.instant())) {
            throw new IllegalArgumentException("Start time must be in the future");
        }
    }
}
