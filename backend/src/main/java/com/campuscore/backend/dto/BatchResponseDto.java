package com.campuscore.backend.dto;

import com.campuscore.backend.entity.Batch;
import java.util.UUID;

public class BatchResponseDto {

    private UUID id;
    private String name;
    private String year;
    private String batchNumber;
    private UUID degreeId;
    private String degreeName;

    public BatchResponseDto() {
    }

    public BatchResponseDto(UUID id, String name, String year, UUID degreeId, String degreeName) {
        this.id = id;
        this.name = name;
        this.year = year;
        this.degreeId = degreeId;
        this.degreeName = degreeName;
    }

    public BatchResponseDto(UUID id, String name, String year, String batchNumber,
                            UUID degreeId, String degreeName) {
        this.id = id;
        this.name = name;
        this.year = year;
        this.batchNumber = batchNumber;
        this.degreeId = degreeId;
        this.degreeName = degreeName;
    }

    public static BatchResponseDto fromEntity(Batch batch) {
        if (batch == null) {
            return null;
        }
        UUID dId = batch.getDegree() != null ? batch.getDegree().getId() : null;
        String dName = batch.getDegree() != null ? batch.getDegree().getName() : null;
        return new BatchResponseDto(batch.getId(), batch.getName(), batch.getYear(),
                batch.getBatchNumber(), dId, dName);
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

    public String getYear() {
        return year;
    }

    public void setYear(String year) {
        this.year = year;
    }

    public String getBatchNumber() {
        return batchNumber;
    }

    public void setBatchNumber(String batchNumber) {
        this.batchNumber = batchNumber;
    }

    public UUID getDegreeId() {
        return degreeId;
    }

    public void setDegreeId(UUID degreeId) {
        this.degreeId = degreeId;
    }

    public String getDegreeName() {
        return degreeName;
    }

    public void setDegreeName(String degreeName) {
        this.degreeName = degreeName;
    }
}