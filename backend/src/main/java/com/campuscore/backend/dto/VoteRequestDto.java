package com.campuscore.backend.dto;

import jakarta.validation.constraints.NotNull;

import java.util.UUID;

public class VoteRequestDto {

    @NotNull(message = "Option is required")
    private UUID optionId;

    public VoteRequestDto() {
    }

    public VoteRequestDto(UUID optionId) {
        this.optionId = optionId;
    }

    public UUID getOptionId() { return optionId; }

    public void setOptionId(UUID optionId) { this.optionId = optionId; }
}