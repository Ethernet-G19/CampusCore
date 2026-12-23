package com.campuscore.backend.dto;

import jakarta.validation.constraints.Size;

public record LedgerReversalRequestDto(
        @Size(max = 1000, message = "Reversal reason must not exceed 1000 characters") String reason) {
}
