package com.campuscore.backend.repository;

import com.campuscore.backend.entity.Poll;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface PollRepository extends JpaRepository<Poll, UUID> {

    Optional<Poll> findByNoticeId(UUID noticeId);

    List<Poll> findByNoticeIdIn(Collection<UUID> noticeIds);
}