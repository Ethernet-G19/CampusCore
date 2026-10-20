package com.campuscore.backend.dto;

import com.campuscore.backend.entity.Degree;
import java.util.UUID;

public class DegreeResponseDto {

    private UUID id;
    private String name;
    private UUID facultyId;
    private String facultyName;

    public DegreeResponseDto() {
    }

    public DegreeResponseDto(UUID id, String name, UUID facultyId, String facultyName) {
        this.id = id;
        this.name = name;
        this.facultyId = facultyId;
        this.facultyName = facultyName;
    }

    public static DegreeResponseDto fromEntity(Degree degree) {
        if (degree == null) {
            return null;
        }
        UUID fId = degree.getFaculty() != null ? degree.getFaculty().getId() : null;
        String fName = degree.getFaculty() != null ? degree.getFaculty().getName() : null;
        return new DegreeResponseDto(degree.getId(), degree.getName(), fId, fName);
    }

    public UUID getId() {
        return id;
    }

    public void setId(UUID id) {
        this.id = id;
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

    public String getFacultyName() {
        return facultyName;
    }

    public void setFacultyName(String facultyName) {
        this.facultyName = facultyName;
    }
}
