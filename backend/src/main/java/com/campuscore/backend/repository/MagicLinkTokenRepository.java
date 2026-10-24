package com.campuscore.backend.repository;

import com.campuscore.backend.entity.MagicLinkToken;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface MagicLinkTokenRepository extends JpaRepository<MagicLinkToken, UUID> {

    @org.springframework.data.jpa.repository.Query("SELECT t FROM MagicLinkToken t WHERE t.token = :hash")
    Optional<MagicLinkToken> findByTokenHash(@org.springframework.data.repository.query.Param("hash") String hash);

    default Optional<MagicLinkToken> findByToken(String rawToken) {
        return findByTokenHash(com.campuscore.backend.util.SecurityUtils.hashToken(rawToken));
    }
}
