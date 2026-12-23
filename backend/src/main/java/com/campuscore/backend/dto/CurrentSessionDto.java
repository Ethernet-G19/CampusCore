package com.campuscore.backend.dto;

import com.campuscore.backend.enums.Role;
import java.util.UUID;

/** Public UI context only: never serialize a User entity or credentials. */
public record CurrentSessionDto(String displayName, Role role, UUID facultyId, String facultyName,
                                UUID batchId, String batchName) {}
