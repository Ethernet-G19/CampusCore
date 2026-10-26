package com.campuscore.backend.repository;

import com.campuscore.backend.entity.MagicLinkToken;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface MagicLinkTokenRepository extends JpaRepository<MagicLinkToken, UUID> {

    Optional<MagicLinkToken> findByTokenHash(String tokenHash);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT t FROM MagicLinkToken t WHERE t.tokenHash = :tokenHash")
    Optional<MagicLinkToken> findForRedemptionByTokenHash(@Param("tokenHash") String tokenHash);

    default Optional<MagicLinkToken> findByToken(String rawToken) {
        return findByTokenHash(com.campuscore.backend.util.SecurityUtils.hashToken(rawToken));
    }
}
