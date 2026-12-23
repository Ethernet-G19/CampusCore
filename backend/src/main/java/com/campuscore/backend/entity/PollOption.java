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

import java.util.Objects;
import java.util.UUID;

@Entity
@Table(name = "poll_options")
public class PollOption {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "id", nullable = false, updatable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "poll_id", nullable = false, updatable = false)
    private Poll poll;

    @Column(name = "option_text", nullable = false, length = 255)
    private String optionText;

    // The column is named "position"; the Java name avoids clashing with the HQL keyword.
    @Column(name = "position", nullable = false)
    private short sortOrder;

    public PollOption() {
    }

    public PollOption(Poll poll, String optionText, short sortOrder) {
        this.poll = poll;
        this.optionText = optionText;
        this.sortOrder = sortOrder;
    }

    public UUID getId() { return id; }

    public void setId(UUID id) { this.id = id; }

    public Poll getPoll() { return poll; }

    public void setPoll(Poll poll) { this.poll = poll; }

    public String getOptionText() { return optionText; }

    public void setOptionText(String optionText) { this.optionText = optionText; }

    public short getSortOrder() { return sortOrder; }

    public void setSortOrder(short sortOrder) { this.sortOrder = sortOrder; }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (o == null || getClass() != o.getClass()) return false;
        PollOption option = (PollOption) o;
        return Objects.equals(id, option.id);
    }

    @Override
    public int hashCode() {
        return Objects.hash(id);
    }
}