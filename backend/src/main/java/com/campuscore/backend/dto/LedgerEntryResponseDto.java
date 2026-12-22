package com.campuscore.backend.dto;

import com.campuscore.backend.entity.LedgerEntry;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.LedgerScope;
import com.campuscore.backend.enums.LedgerTransactionType;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record LedgerEntryResponseDto(
        UUID id,
        LedgerScope scope,
        UUID facultyId,
        UUID batchId,
        LedgerTransactionType type,
        String amount,
        String category,
        String description,
        LocalDate transactionDate,
        UUID creatorId,
        String creatorName,
        Instant createdAt,
        UUID reversesEntryId,
        boolean hasReceipt,
        boolean hasBeenReversed) {

    public static LedgerEntryResponseDto fromEntity(LedgerEntry entry) {
        User creator = entry.getCreatedBy();
        return new LedgerEntryResponseDto(
                entry.getId(), entry.getScope(), entry.getFaculty().getId(),
                entry.getBatch() != null ? entry.getBatch().getId() : null,
                entry.getType(), entry.getAmount().setScale(2).toPlainString(), entry.getCategory(), entry.getDescription(),
                entry.getTransactionDate(), creator.getId(),
                creator.getFirstName() + " " + creator.getLastName(), entry.getCreatedAt(),
                entry.getReversesEntry() != null ? entry.getReversesEntry().getId() : null,
                entry.getReceiptStorageKey() != null && !entry.getReceiptStorageKey().isBlank(), false);
    }

    public static LedgerEntryResponseDto fromEntity(LedgerEntry entry, boolean hasBeenReversed) {
        LedgerEntryResponseDto base = fromEntity(entry);
        return new LedgerEntryResponseDto(base.id(), base.scope(), base.facultyId(), base.batchId(), base.type(),
                base.amount(), base.category(), base.description(), base.transactionDate(), base.creatorId(),
                base.creatorName(), base.createdAt(), base.reversesEntryId(), base.hasReceipt(), hasBeenReversed);
    }

    /** Student ledger views omit free-text and creator details that may contain personal information. */
    public static LedgerEntryResponseDto forStudent(LedgerEntry entry, boolean hasBeenReversed) {
        return new LedgerEntryResponseDto(
                entry.getId(), entry.getScope(), entry.getFaculty().getId(),
                entry.getBatch() != null ? entry.getBatch().getId() : null,
                entry.getType(), entry.getAmount().setScale(2).toPlainString(),
                "Batch transaction", "Transaction recorded for this batch.", entry.getTransactionDate(),
                null, null, entry.getCreatedAt(), entry.getReversesEntry() != null ? entry.getReversesEntry().getId() : null,
                false, hasBeenReversed);
    }
}
