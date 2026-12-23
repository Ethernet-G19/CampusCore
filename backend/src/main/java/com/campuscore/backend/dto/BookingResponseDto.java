package com.campuscore.backend.dto;

import com.campuscore.backend.entity.FacilityBooking;
import com.campuscore.backend.enums.BookingStatus;
import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.Instant;
import java.util.UUID;

/** Public scalar fields only; never serialize User entities or their credentials. */
public record BookingResponseDto(UUID id, UUID facilityId, String facilityName, UUID facultyId,
                                 UUID requesterId, UUID reviewerId, String purpose, Instant startTime,
                                 Instant endTime, BookingStatus status, Instant createdAt, Instant reviewedAt,
                                 @JsonInclude(JsonInclude.Include.NON_NULL) String requesterName) {

    public static BookingResponseDto fromEntity(FacilityBooking booking) {
        return project(booking, null);
    }

    /** Called only after the service authorizes and scopes the administrator review queue. */
    public static BookingResponseDto forReview(FacilityBooking booking) {
        String first = booking.getRequester().getFirstName();
        String last = booking.getRequester().getLastName();
        String name = ((first == null ? "" : first.strip()) + " " + (last == null ? "" : last.strip())).strip();
        return project(booking, name.isEmpty() ? null : name);
    }

    private static BookingResponseDto project(FacilityBooking booking, String requesterName) {
        return new BookingResponseDto(booking.getId(), booking.getFacility().getId(),
                booking.getFacility().getName(), booking.getFacility().getFaculty().getId(),
                booking.getRequester().getId(), booking.getReviewer() == null ? null : booking.getReviewer().getId(),
                booking.getPurpose(), booking.getStartTime(), booking.getEndTime(), booking.getStatus(),
                booking.getCreatedAt(), booking.getReviewedAt(), requesterName);
    }
}
