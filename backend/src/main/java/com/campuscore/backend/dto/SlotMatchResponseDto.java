package com.campuscore.backend.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record SlotMatchResponseDto(
        UUID batchId,
        Instant windowStart,
        Instant windowEnd,
        String zoneId,
        int minDurationMinutes,
        long participantCount,
        String statusNote,
        List<FreeSlotDto> freeSlots
) {
}