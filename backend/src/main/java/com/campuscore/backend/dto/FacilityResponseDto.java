package com.campuscore.backend.dto;

import com.campuscore.backend.entity.Facility;

import java.util.UUID;

public record FacilityResponseDto(UUID id, String name, String location, String description,
                                  int capacity, UUID facultyId, String facultyName, boolean active) {

    public static FacilityResponseDto fromEntity(Facility facility) {
        return new FacilityResponseDto(facility.getId(), facility.getName(), facility.getLocation(),
                facility.getDescription(), facility.getCapacity(), facility.getFaculty().getId(),
                facility.getFaculty().getName(), facility.isActive());
    }
}
