package com.campuscore.backend.dto;

import com.campuscore.backend.enums.Role;

import java.util.UUID;

public record SubRepStatusResponseDto(
        UUID userId,
        String email,
        String firstName,
        String lastName,
        Role role,
        UUID facultyId,
        String facultyName,
        UUID degreeId,
        String degreeName,
        UUID batchId,
        String batchName
) {
}
