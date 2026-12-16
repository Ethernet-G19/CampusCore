package com.campuscore.backend.dto;

import com.campuscore.backend.enums.EventScope;
import com.campuscore.backend.enums.Role;

import java.util.List;
import java.util.UUID;

public record CalendarContextDto(
        String displayName,
        Role role,
        boolean canCreateEvents,
        List<EventScope> allowedScopes,
        UUID facultyId,
        String facultyName,
        UUID degreeId,
        String degreeName,
        UUID batchId,
        String batchName,
        List<OptionDto> faculties,
        List<DegreeOptionDto> degrees,
        List<BatchOptionDto> batches
) {
    public record OptionDto(UUID id, String name) {}
    public record DegreeOptionDto(UUID id, String name, UUID facultyId) {}
    public record BatchOptionDto(UUID id, String name, String year, UUID degreeId, UUID facultyId) {}
}
