package com.campuscore.backend.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Counts and percentages only. Voter identities are never part of this response. */
public record PollResultsDto(
        UUID pollId,
        UUID noticeId,
        String question,
        Instant closesAt,
        Instant closedAt,
        boolean open,
        long totalVotes,
        UUID myVoteOptionId,
        List<OptionResult> options) {

    public record OptionResult(UUID id, String text, long votes, double percentage) {
    }
}