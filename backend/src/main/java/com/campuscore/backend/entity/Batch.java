package com.campuscore.backend.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.Objects;
import java.util.UUID;

@Entity
@Table(
    name = "batches",
    uniqueConstraints = {
        @UniqueConstraint(name = "uq_batch_name_per_degree", columnNames = {"name", "degree_id"})
    }
)
public class Batch {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "id", nullable = false, updatable = false)
    private UUID id;

    @NotBlank(message = "Batch name is required")
    @Size(max = 100, message = "Batch name must not exceed 100 characters")
    @Column(name = "name", nullable = false, length = 100)
    private String name;

    @NotBlank(message = "Year is required")
    @Pattern(regexp = "^\\d{4}$", message = "Year must be a 4-digit number")
    @Column(name = "year", nullable = false, length = 4)
    private String year;

    /**
     * Cohort identity (e.g. "B24"). Shared by the degree-specific batch rows of one
     * intake. Optional: null means the batch has no cohort and receives no cohort notices.
     */
    @Pattern(regexp = "^B\\d{1,6}$", message = "Batch number must look like B24")
    @Column(name = "batch_number", length = 20)
    private String batchNumber;

    @NotNull(message = "Degree is required")
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "degree_id", nullable = false)
    private Degree degree;

    public Batch() {
    }

    public Batch(String name, String year, Degree degree) {
        this.name = name;
        this.year = year;
        this.degree = degree;
    }

    public Batch(UUID id, String name, String year, Degree degree) {
        this.id = id;
        this.name = name;
        this.year = year;
        this.degree = degree;
    }

    public Batch(UUID id, String name, String year, String batchNumber, Degree degree) {
        this.id = id;
        this.name = name;
        this.year = year;
        this.batchNumber = batchNumber;
        this.degree = degree;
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

    public Degree getDegree() {
        return degree;
    }

    public void setDegree(Degree degree) {
        this.degree = degree;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (o == null || getClass() != o.getClass()) return false;
        Batch batch = (Batch) o;
        return Objects.equals(id, batch.id);
    }

    @Override
    public int hashCode() {
        return Objects.hash(id);
    }
}