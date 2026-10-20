package com.campuscore.backend.dto;

import com.campuscore.backend.entity.Faculty;
import java.util.UUID;

public class FacultyResponseDto {

    private UUID id;
    private String name;

    public FacultyResponseDto() {
    }

    public FacultyResponseDto(UUID id, String name) {
        this.id = id;
        this.name = name;
    }

    public static FacultyResponseDto fromEntity(Faculty faculty) {
        if (faculty == null) {
            return null;
        }
        return new FacultyResponseDto(faculty.getId(), faculty.getName());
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
}
