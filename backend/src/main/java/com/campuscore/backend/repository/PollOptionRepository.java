package com.campuscore.backend.repository;

import com.campuscore.backend.entity.PollOption;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface PollOptionRepository extends JpaRepository<PollOption, UUID> {

    List<PollOption> findByPollIdOrderBySortOrderAsc(UUID pollId);

    /** Removes every option of one poll. Used only when the whole notice is deleted. */
    @Modifying(flushAutomatically = true)
    @Query("DELETE FROM PollOption o WHERE o.poll.id = :pollId")
    int deleteOptionsOfPoll(@Param("pollId") UUID pollId);
}