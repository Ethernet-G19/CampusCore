package com.campuscore.backend.repository;

import com.campuscore.backend.entity.Poll;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface PollRepository extends JpaRepository<Poll, UUID> {

    Optional<Poll> findByNoticeId(UUID noticeId);

    /** Removes one poll row (its votes and options must already be gone). */
    @Modifying(flushAutomatically = true)
    @Query("DELETE FROM Poll p WHERE p.id = :id")
    int deletePollRow(@Param("id") UUID id);

    List<Poll> findByNoticeIdIn(Collection<UUID> noticeIds);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM Poll p WHERE p.id = :id")
    Optional<Poll> findByIdForUpdate(@Param("id") UUID id);
}