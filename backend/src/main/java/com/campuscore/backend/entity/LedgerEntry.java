package com.campuscore.backend.entity;

import com.campuscore.backend.enums.LedgerScope;
import com.campuscore.backend.enums.LedgerTransactionType;
import jakarta.persistence.*;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "ledger_entries")
public class LedgerEntry {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "id", nullable = false, updatable = false)
    private UUID id;

    @NotNull
    @Enumerated(EnumType.STRING)
    @Column(name = "scope", nullable = false, length = 20, updatable = false)
    private LedgerScope scope;

    @NotNull
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "faculty_id", nullable = false, updatable = false)
    private Faculty faculty;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "batch_id", updatable = false)
    private Batch batch;

    @NotNull
    @Enumerated(EnumType.STRING)
    @Column(name = "type", nullable = false, length = 20, updatable = false)
    private LedgerTransactionType type;

    @NotNull
    @Positive
    @Digits(integer = 12, fraction = 2)
    @Column(name = "amount", nullable = false, precision = 14, scale = 2, updatable = false)
    private BigDecimal amount;

    @NotBlank
    @Size(max = 100)
    @Column(name = "category", nullable = false, length = 100, updatable = false)
    private String category;

    @NotBlank
    @Column(name = "description", nullable = false, columnDefinition = "TEXT", updatable = false)
    private String description;

    @NotNull
    @Column(name = "transaction_date", nullable = false, updatable = false)
    private LocalDate transactionDate;

    @Size(max = 512)
    @Column(name = "receipt_storage_key", length = 512, updatable = false)
    private String receiptStorageKey;

    @NotNull
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "created_by", nullable = false, updatable = false)
    private User createdBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "reverses_entry_id", updatable = false)
    private LedgerEntry reversesEntry;

    protected LedgerEntry() {
    }

    public LedgerEntry(LedgerScope scope, Faculty faculty, Batch batch, LedgerTransactionType type,
                       BigDecimal amount, String category, String description, LocalDate transactionDate,
                       String receiptStorageKey, User createdBy, LedgerEntry reversesEntry) {
        this.scope = scope;
        this.faculty = faculty;
        this.batch = batch;
        this.type = type;
        this.amount = amount;
        this.category = category;
        this.description = description;
        this.transactionDate = transactionDate;
        this.receiptStorageKey = receiptStorageKey;
        this.createdBy = createdBy;
        this.reversesEntry = reversesEntry;
    }

    @PrePersist
    protected void onCreate() {
        this.createdAt = Instant.now();
    }

    public UUID getId() { return id; }
    public LedgerScope getScope() { return scope; }
    public Faculty getFaculty() { return faculty; }
    public Batch getBatch() { return batch; }
    public LedgerTransactionType getType() { return type; }
    public BigDecimal getAmount() { return amount; }
    public String getCategory() { return category; }
    public String getDescription() { return description; }
    public LocalDate getTransactionDate() { return transactionDate; }
    public String getReceiptStorageKey() { return receiptStorageKey; }
    public User getCreatedBy() { return createdBy; }
    public Instant getCreatedAt() { return createdAt; }
    public LedgerEntry getReversesEntry() { return reversesEntry; }
}
