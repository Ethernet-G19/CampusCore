package com.campuscore.backend.dto;

import com.campuscore.backend.enums.Role;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.util.Locale;
import java.util.UUID;

public class AppointRepRequest {

    @Email(message = "Must be a valid email address")
    @NotBlank(message = "Email is required")
    private String email;

    @NotNull(message = "Role is required")
    private Role role;

    @NotNull(message = "Faculty ID is required")
    private UUID facultyId;

    private UUID batchId;

    public AppointRepRequest() {
    }

    public String getEmail() { return email; }

    public void setEmail(String email) {
        this.email = email != null ? email.trim().toLowerCase(Locale.ROOT) : null;
    }

    public Role getRole() { return role; }

    public void setRole(Role role) { this.role = role; }

    public UUID getFacultyId() { return facultyId; }

    public void setFacultyId(UUID facultyId) { this.facultyId = facultyId; }

    public UUID getBatchId() { return batchId; }

    public void setBatchId(UUID batchId) { this.batchId = batchId; }
}
