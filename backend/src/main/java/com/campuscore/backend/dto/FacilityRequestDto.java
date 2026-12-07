package com.campuscore.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.util.UUID;

/** Creation input. Faculty selection must be authorized by the service before persistence. */
public record FacilityRequestDto(
        @NotBlank @Size(max = 150) String name,
        @NotBlank @Size(max = 255) String location,
        @Size(max = 2000) String description,
        @NotNull @Positive Integer capacity,
        @NotNull UUID facultyId) {
}
