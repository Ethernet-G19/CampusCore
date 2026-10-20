package com.campuscore.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;

public class DegreeRequestDto {

    @NotBlank(message = "Degree name is required")
    @Size(max = 150, message = "Degree name must not exceed 150 characters")
    private String name;

    @NotNull(message = "Faculty ID is required")
    private UUID facultyId;

    public DegreeRequestDto() {
    }

    public DegreeRequestDto(String name, UUID facultyId) {
        this.name = name;
        this.facultyId = facultyId;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public UUID getFacultyId() {
        return facultyId;
    }

    public void setFacultyId(UUID facultyId) {
        this.facultyId = facultyId;
    }
}
