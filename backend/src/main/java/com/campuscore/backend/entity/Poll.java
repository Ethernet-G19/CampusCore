package com.campuscore.backend.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

@Entity
@Table(name = "polls")
public class Poll {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "id", nullable = false, updatable = false)
    private UUID id;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "notice_id", nullable = false, updatable = false, unique = true)
    private Notice notice;

    @Column(name = "question", nullable = false, length = 500)
    private String question;

    @Column(name = "closes_at", nullable = false)
    private Instant closesAt;

    @Column(name = "closed_at")
    private Instant closedAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    public Poll() {
    }

    public Poll(Notice notice, String question, Instant closesAt) {
        this.notice = notice;
        this.question = question;
        this.closesAt = closesAt;
    }

    @PrePersist
    protected void onCreate() {
        this.createdAt = Instant.now();
    }

    /** A poll accepts votes only while it is not manually closed and the deadline has not passed. */
    public boolean isOpenAt(Instant now) {
        return closedAt == null && now.isBefore(closesAt);
    }

    public UUID getId() { return id; }

    public void setId(UUID id) { this.id = id; }

    public Notice getNotice() { return notice; }

    public void setNotice(Notice notice) { this.notice = notice; }

    public String getQuestion() { return question; }

    public void setQuestion(String question) { this.question = question; }

    public Instant getClosesAt() { return closesAt; }

    public void setClosesAt(Instant closesAt) { this.closesAt = closesAt; }

    public Instant getClosedAt() { return closedAt; }

    public void setClosedAt(Instant closedAt) { this.closedAt = closedAt; }

    public Instant getCreatedAt() { return createdAt; }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (o == null || getClass() != o.getClass()) return false;
        Poll poll = (Poll) o;
        return Objects.equals(id, poll.id);
    }

    @Override
    public int hashCode() {
        return Objects.hash(id);
    }
}