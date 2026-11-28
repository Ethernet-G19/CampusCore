package com.campuscore.backend.dto;

import java.util.UUID;

/** One degree a rep may target with a DEGREE_BATCH notice. Public UI data only. */
public record DegreeOptionDto(UUID id, String name) {}