package com.campuscore.backend.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.UUID;

public class BatchRequestDto {

    @NotBlank(message = "Batch name is required")
    @Size(max = 100, message = "Batch name must not exceed 100 characters")
    private String name;

    @NotBlank(message = "Year is required")
    @Pattern(regexp = "^\\d{4}$", message = "Year must be a 4-digit number")
    private String year;

    @NotNull(message = "Degree ID is required")
    private UUID degreeId;

    @Pattern(regexp = "^[Bb]\\d{1,6}$", message = "Batch number must look like B24")
    private String batchNumber;

    /**
     * True only when the JSON body contained a "batchNumber" key (a value or an explicit null).
     * An omitted key leaves this false, so updates can tell "not sent" apart from "clear it".
     */
    private boolean batchNumberProvided;

    public BatchRequestDto() {
    }

    public BatchRequestDto(String name, String year, UUID degreeId) {
        this.name = name;
        this.year = year;
        this.degreeId = degreeId;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getYear() {
        return year;
    }

    public void setYear(String year) {
        this.year = year;
    }

    public UUID getDegreeId() {
        return degreeId;
    }

    public void setDegreeId(UUID degreeId) {
        this.degreeId = degreeId;
    }

    public String getBatchNumber() {
        return batchNumber;
    }

    /** Trims input; blank becomes null (an explicit clear). Marks the field as provided. */
    public void setBatchNumber(String batchNumber) {
        this.batchNumberProvided = true;
        this.batchNumber = (batchNumber == null || batchNumber.isBlank()) ? null : batchNumber.trim();
    }

    @JsonIgnore
    public boolean isBatchNumberProvided() {
        return batchNumberProvided;
    }
}