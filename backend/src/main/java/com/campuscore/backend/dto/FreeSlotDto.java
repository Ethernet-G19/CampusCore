package com.campuscore.backend.dto;

import java.time.Instant;

public record FreeSlotDto(
        Instant startTime,
        Instant endTime,
        long durationMinutes
) {
}