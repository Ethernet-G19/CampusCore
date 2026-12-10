package com.campuscore.backend.repository;

import com.campuscore.backend.entity.PollVote;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface PollVoteRepository extends JpaRepository<PollVote, UUID> {

    boolean existsByPollIdAndUserId(UUID pollId, UUID userId);

    /** Removes every ballot of one poll. Used only when the whole notice is deleted. */
    @Modifying(flushAutomatically = true)
    @Query("DELETE FROM PollVote v WHERE v.poll.id = :pollId")
    int deleteVotesOfPoll(@Param("pollId") UUID pollId);

    Optional<PollVote> findByPollIdAndUserId(UUID pollId, UUID userId);

    /** One row per option that has votes: [optionId, count]. Options with no votes have no row. */
    @Query("SELECT v.option.id, COUNT(v) FROM PollVote v WHERE v.poll.id = :pollId GROUP BY v.option.id")
    List<Object[]> countVotesByOption(@Param("pollId") UUID pollId);
}