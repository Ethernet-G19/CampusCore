package com.campuscore.backend.dto;

import com.campuscore.backend.enums.LedgerScope;
import com.campuscore.backend.enums.LedgerTransactionType;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

public record LedgerEntryRequestDto(
        @NotNull(message = "Scope is required") LedgerScope scope,
        @NotNull(message = "Faculty ID is required") UUID facultyId,
        UUID batchId,
        @NotNull(message = "Transaction type is required") LedgerTransactionType type,
        @NotNull(message = "Amount is required")
        @Positive(message = "Amount must be positive")
        @Digits(integer = 12, fraction = 2, message = "Amount must have at most 12 integer digits and 2 decimal places")
        BigDecimal amount,
        @NotBlank(message = "Category is required")
        @Size(max = 100, message = "Category must not exceed 100 characters") String category,
        @NotBlank(message = "Description is required") String description,
        @NotNull(message = "Transaction date is required") LocalDate transactionDate) {
}
