package com.campuscore.backend.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Future;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.UUID;

/** No client-controlled identity, faculty, status, reviewer or audit fields. */
public record BookingRequestDto(
        @NotNull UUID facilityId,
        @NotNull @Future(message = "Start time must be in the future") Instant startTime,
        @NotNull @Future(message = "End time must be in the future") Instant endTime,
        @NotBlank @Size(max = 2000) String purpose) {

    @JsonIgnore
    @AssertTrue(message = "End time must be after start time")
    public boolean isTimeRangeValid() {
        return startTime == null || endTime == null || startTime.isBefore(endTime);
    }
}
