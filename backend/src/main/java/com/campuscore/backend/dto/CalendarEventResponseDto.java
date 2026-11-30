package com.campuscore.backend.dto;

import com.campuscore.backend.entity.CalendarEvent;
import com.campuscore.backend.enums.EventScope;
import com.campuscore.backend.enums.EventType;

import java.time.Instant;
import java.util.UUID;

public record CalendarEventResponseDto(
        UUID id,
        String title,
        String description,
        EventType eventType,
        EventScope scope,
        UUID facultyId,
        String facultyName,
        UUID degreeId,
        String degreeName,
        UUID batchId,
        String batchName,
        Instant startTime,
        Instant endTime,
        String timezone,
        UUID createdById,
        String createdByEmail,
        Instant createdAt
) {
    public static CalendarEventResponseDto fromEntity(CalendarEvent event) {
        return new CalendarEventResponseDto(
                event.getId(),
                event.getTitle(),
                event.getDescription(),
                event.getEventType(),
                event.getScope(),
                event.getFaculty() != null ? event.getFaculty().getId() : null,
                event.getFaculty() != null ? event.getFaculty().getName() : null,
                event.getDegree() != null ? event.getDegree().getId() : null,
                event.getDegree() != null ? event.getDegree().getName() : null,
                event.getBatch() != null ? event.getBatch().getId() : null,
                event.getBatch() != null ? event.getBatch().getName() : null,
                event.getStartTime(),
                event.getEndTime(),
                event.getTimezone(),
                event.getCreatedBy() != null ? event.getCreatedBy().getId() : null,
                event.getCreatedBy() != null ? event.getCreatedBy().getEmail() : null,
                event.getCreatedAt()
        );
    }
}