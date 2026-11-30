package com.campuscore.backend.dto;

import com.campuscore.backend.entity.UserBusySlot;

import java.time.Instant;
import java.time.LocalTime;
import java.util.UUID;

public record BusySlotResponseDto(
        UUID id,
        Short dayOfWeek,
        LocalTime startTime,
        LocalTime endTime,
        String zoneId,
        boolean active,
        Instant createdAt
) {
    public static BusySlotResponseDto fromEntity(UserBusySlot slot) {
        return new BusySlotResponseDto(
                slot.getId(),
                slot.getDayOfWeek(),
                slot.getStartTime(),
                slot.getEndTime(),
                slot.getZoneId(),
                slot.isActive(),
                slot.getCreatedAt()
        );
    }
}