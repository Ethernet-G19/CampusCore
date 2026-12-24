package com.campuscore.backend.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.UUID;

public class SlotMatchRequestDto {

    private UUID batchId;

    @NotNull(message = "Window start ('from') is required")
    private Instant from;

    @NotNull(message = "Window end ('to') is required")
    private Instant to;

    @Min(value = 15, message = "Minimum meeting duration must be at least 15 minutes")
    @Max(value = 1440, message = "Minimum meeting duration must not exceed 1440 minutes")
    private Integer minDurationMinutes = 30;

    @Size(max = 64, message = "Timezone identifier must not exceed 64 characters")
    private String zoneId;

    public UUID getBatchId() {
        return batchId;
    }

    public void setBatchId(UUID batchId) {
        this.batchId = batchId;
    }

    public Instant getFrom() {
        return from;
    }

    public void setFrom(Instant from) {
        this.from = from;
    }

    public Instant getTo() {
        return to;
    }

    public void setTo(Instant to) {
        this.to = to;
    }

    public Integer getMinDurationMinutes() {
        return minDurationMinutes;
    }

    public void setMinDurationMinutes(Integer minDurationMinutes) {
        this.minDurationMinutes = minDurationMinutes;
    }

    public String getZoneId() {
        return zoneId;
    }

    public void setZoneId(String zoneId) {
        this.zoneId = zoneId;
    }
}