package com.campuscore.backend.dto;

import com.campuscore.backend.enums.Role;

import java.time.Instant;
import java.util.UUID;

public record RosterMemberDto(
        UUID userId,
        String email,
        String firstName,
        String lastName,
        Role role,
        ActivationStatus activationStatus,
        UUID facultyId,
        String facultyName,
        UUID degreeId,
        String degreeName,
        UUID batchId,
        String batchName,
        String batchYear,
        Instant invitedAt,
        Instant invitationExpiresAt
) {
}
