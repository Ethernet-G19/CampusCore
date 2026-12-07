package com.campuscore.backend.service;

import java.time.Instant;
import java.util.Objects;

/** A positive half-open [startTime, endTime) interval, including historical intervals. */
public record BookingTimeRange(Instant startTime, Instant endTime) {

    public BookingTimeRange {
        if (startTime == null || endTime == null) {
            throw new IllegalArgumentException("Start time and end time are required");
        }
        if (!startTime.isBefore(endTime)) {
            throw new IllegalArgumentException("End time must be after start time");
        }
    }

    public boolean overlaps(BookingTimeRange other) {
        Objects.requireNonNull(other, "Time range is required");
        return startTime.isBefore(other.endTime) && endTime.isAfter(other.startTime);
    }
}
