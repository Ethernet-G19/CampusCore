package com.campuscore.backend.service;

import com.campuscore.backend.dto.BookingRequestDto;
import com.campuscore.backend.dto.BookingResponseDto;
import com.campuscore.backend.entity.Facility;
import com.campuscore.backend.entity.FacilityBooking;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.BookingStatus;
import com.campuscore.backend.enums.Role;
import org.springframework.security.access.AccessDeniedException;
import com.campuscore.backend.exception.BookingValidationException;
import com.campuscore.backend.exception.InvalidOperationException;
import com.campuscore.backend.exception.ResourceNotFoundException;
import com.campuscore.backend.repository.FacilityBookingRepository;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;

@Service
@Transactional
public class BookingService {
    private final FacilityBookingRepository bookings;
    private final FacilityService facilities;
    private final BookingAccessPolicy access;
    private final BookingInputValidator input;
    private final BookingRules rules;
    private final BookingConflictChecker conflicts;
    private final Clock clock;

    public BookingService(FacilityBookingRepository bookings, FacilityService facilities, BookingAccessPolicy access,
                          BookingInputValidator input, BookingRules rules, BookingConflictChecker conflicts,
                          @Qualifier("bookingClock") Clock clock) {
        this.bookings = bookings;
        this.facilities = facilities;
        this.access = access;
        this.input = input;
        this.rules = rules;
        this.conflicts = conflicts;
        this.clock = clock;
    }

    public BookingResponseDto request(BookingRequestDto request, String email) {
        User actor = access.actor(email);
        input.validate(request);
        Facility facility = facilities.lockAccessible(request.facilityId(), actor);
        requireActive(facility);
        BookingTimeRange range = futureRange(request.startTime(), request.endTime());
        conflicts.requireNoApprovedOverlap(facility.getFaculty().getId(), facility.getId(), range);
        FacilityBooking booking = new FacilityBooking(facility, actor, range.startTime(), range.endTime(), request.purpose().trim());
        return BookingResponseDto.fromEntity(bookings.saveAndFlush(booking));
    }

    @Transactional(readOnly = true)
    public List<BookingResponseDto> mine(String email) {
        User actor = access.actor(email);
        List<FacilityBooking> result = access.isGlobal(actor)
                ? bookings.findByRequester_IdOrderByCreatedAtDescIdDesc(actor.getId())
                : bookings.findByRequester_IdAndFacility_Faculty_IdOrderByCreatedAtDescIdDesc(actor.getId(), access.facultyId(actor));
        return result.stream().map(BookingResponseDto::fromEntity).toList();
    }

    @Transactional(readOnly = true)
    public List<BookingResponseDto> pending(String email) {
        User actor = access.actor(email);
        access.requireReviewer(actor);
        List<FacilityBooking> result;
        if (access.isGlobal(actor)) {
            result = bookings.findByStatusOrderByCreatedAtAscIdAsc(BookingStatus.PENDING);
        } else if (actor.getRole() == Role.MAIN_REP) {
            result = bookings.findPendingForOtherRequesters(access.facultyId(actor), actor.getId());
        } else {
            result = bookings.findByStatusAndFacility_Faculty_IdOrderByCreatedAtAscIdAsc(BookingStatus.PENDING, access.facultyId(actor));
        }
        return result.stream().map(BookingResponseDto::forReview).toList();
    }

    public BookingResponseDto approve(UUID id, String email) { return review(id, email, BookingStatus.APPROVED); }
    public BookingResponseDto reject(UUID id, String email) { return review(id, email, BookingStatus.REJECTED); }

    private BookingResponseDto review(UUID id, String email, BookingStatus decision) {
        User actor = access.actor(email);
        access.requireReviewer(actor);
        FacilityBooking booking = lockBooking(id, actor);
        if (actor.getRole() == Role.MAIN_REP && actor.getId().equals(booking.getRequester().getId())) {
            throw new AccessDeniedException("You cannot review your own booking");
        }
        rules.requireTransition(booking.getStatus(), decision);
        if (decision == BookingStatus.APPROVED) {
            requireActive(booking.getFacility());
            BookingTimeRange range = futureRange(booking.getStartTime(), booking.getEndTime());
            conflicts.requireNoApprovedOverlap(booking.getFacility().getFaculty().getId(), booking.getFacility().getId(), range);
        }
        booking.review(decision, actor, clock.instant());
        return BookingResponseDto.fromEntity(bookings.saveAndFlush(booking));
    }

    public BookingResponseDto cancel(UUID id, String email) {
        User actor = access.actor(email);
        FacilityBooking booking = lockBooking(id, actor);
        rules.requireCancellationEligible(actor.getId(), booking.getRequester().getId(), booking.getStatus(), booking.getStartTime());
        booking.cancel();
        return BookingResponseDto.fromEntity(bookings.saveAndFlush(booking));
    }

    private FacilityBooking lockBooking(UUID id, User actor) {
        UUID facilityId = bookings.findFacilityIdByBookingId(id)
                .orElseThrow(() -> new ResourceNotFoundException("Booking was not found"));
        facilities.lockAccessible(facilityId, actor);
        return bookings.findForUpdate(id).orElseThrow(() -> new ResourceNotFoundException("Booking was not found"));
    }

    private BookingTimeRange futureRange(Instant start, Instant end) {
        try {
            // PostgreSQL stores microseconds. Normalize first, then reject collapsed or expired ranges.
            return rules.requireFutureRange(start.truncatedTo(ChronoUnit.MICROS), end.truncatedTo(ChronoUnit.MICROS));
        } catch (IllegalArgumentException ex) {
            throw new BookingValidationException(ex.getMessage());
        }
    }

    private void requireActive(Facility facility) {
        if (!facility.isActive()) throw new InvalidOperationException("This facility is not accepting bookings");
    }
}
