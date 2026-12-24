package com.campuscore.backend.entity;

import com.campuscore.backend.enums.BookingStatus;
import com.campuscore.backend.service.BookingRules;
import com.campuscore.backend.exception.InvalidOperationException;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

@Entity
@Table(name = "facility_bookings")
public class FacilityBooking {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(nullable = false, updatable = false)
    private UUID id;

    // Faculty scope is inherited from the immutable facility relationship.
    @NotNull
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "facility_id", nullable = false, updatable = false)
    private Facility facility;

    // Always supplied by the service from the authenticated account, never a request DTO.
    @NotNull
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "requester_id", nullable = false, updatable = false)
    private User requester;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "reviewer_id")
    private User reviewer;

    @NotNull
    @Column(name = "start_time", nullable = false, updatable = false, columnDefinition = "TIMESTAMPTZ")
    private Instant startTime;

    @NotNull
    @Column(name = "end_time", nullable = false, updatable = false, columnDefinition = "TIMESTAMPTZ")
    private Instant endTime;

    @NotBlank
    @Size(max = 2000)
    @Column(nullable = false, updatable = false, length = 2000)
    private String purpose;

    @NotNull
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private BookingStatus status = BookingStatus.PENDING;

    @Column(name = "created_at", nullable = false, updatable = false, columnDefinition = "TIMESTAMPTZ")
    private Instant createdAt;

    @Column(name = "reviewed_at", columnDefinition = "TIMESTAMPTZ")
    private Instant reviewedAt;

    protected FacilityBooking() {
    }

    public FacilityBooking(Facility facility, User requester, Instant startTime, Instant endTime, String purpose) {
        this.facility = Objects.requireNonNull(facility, "Facility is required");
        this.requester = Objects.requireNonNull(requester, "Requester is required");
        this.startTime = Objects.requireNonNull(startTime, "Start time is required");
        this.endTime = Objects.requireNonNull(endTime, "End time is required");
        if (!startTime.isBefore(endTime)) {
            throw new IllegalArgumentException("End time must be after start time");
        }
        this.purpose = purpose;
    }

    @PrePersist
    protected void onCreate() {
        createdAt = Instant.now();
    }

    /** Service must authorize the reviewer and hold facility/booking locks before this mutation. */
    public void review(BookingStatus decision, User actor, Instant reviewedAt) {
        if ((decision != BookingStatus.APPROVED && decision != BookingStatus.REJECTED)
                || !BookingRules.isAllowedTransition(status, decision)) {
            throw new InvalidOperationException("Booking status transition is not allowed");
        }
        Objects.requireNonNull(actor, "Reviewer is required");
        Objects.requireNonNull(reviewedAt, "Review timestamp is required");
        this.reviewer = actor;
        this.reviewedAt = reviewedAt;
        this.status = decision;
    }

    /** Service must check requester ownership and time eligibility while holding the same locks. */
    public void cancel() {
        if (!BookingRules.isAllowedTransition(status, BookingStatus.CANCELLED)) {
            throw new InvalidOperationException("Booking status transition is not allowed");
        }
        status = BookingStatus.CANCELLED;
    }

    public UUID getId() { return id; }
    public Facility getFacility() { return facility; }
    public User getRequester() { return requester; }
    public User getReviewer() { return reviewer; }
    public Instant getStartTime() { return startTime; }
    public Instant getEndTime() { return endTime; }
    public String getPurpose() { return purpose; }
    public BookingStatus getStatus() { return status; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getReviewedAt() { return reviewedAt; }
}
