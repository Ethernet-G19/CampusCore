package com.campuscore.backend.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

public class BulkInviteStudentsRequest {

    @NotNull(message = "Faculty ID is required")
    private UUID facultyId;

    @NotNull(message = "Batch ID is required")
    private UUID batchId;

    @NotEmpty(message = "At least one student email is required")
    @Size(max = 100, message = "A maximum of 100 student emails can be invited per request")
    private List<String> emails;

    public BulkInviteStudentsRequest() {
    }

    public UUID getFacultyId() {
        return facultyId;
    }

    public void setFacultyId(UUID facultyId) {
        this.facultyId = facultyId;
    }

    public UUID getBatchId() {
        return batchId;
    }

    public void setBatchId(UUID batchId) {
        this.batchId = batchId;
    }

    public List<String> getEmails() {
        return emails;
    }

    public void setEmails(List<String> emails) {
        this.emails = emails;
    }
}
