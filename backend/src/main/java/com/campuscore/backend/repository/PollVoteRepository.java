package com.campuscore.backend.repository;

import com.campuscore.backend.entity.PollVote;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.UUID;

@Repository
public interface PollVoteRepository extends JpaRepository<PollVote, UUID> {

    boolean existsByPollIdAndUserId(UUID pollId, UUID userId);
}