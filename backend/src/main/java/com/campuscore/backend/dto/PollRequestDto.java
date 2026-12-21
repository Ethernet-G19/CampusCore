package com.campuscore.backend.dto;

import java.time.Instant;
import java.util.List;

public class PollRequestDto {

    private String question;
    private Instant closesAt;
    private List<String> options;

    public PollRequestDto() {
    }

    public PollRequestDto(String question, Instant closesAt, List<String> options) {
        this.question = question;
        this.closesAt = closesAt;
        this.options = options;
    }

    public String getQuestion() { return question; }

    public void setQuestion(String question) { this.question = question; }

    public Instant getClosesAt() { return closesAt; }

    public void setClosesAt(Instant closesAt) { this.closesAt = closesAt; }

    public List<String> getOptions() { return options; }

    public void setOptions(List<String> options) { this.options = options; }
}