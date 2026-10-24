package com.campuscore.backend.repository;

import com.campuscore.backend.entity.RefreshToken;
import com.campuscore.backend.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface RefreshTokenRepository extends JpaRepository<RefreshToken, UUID> {

    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = "user")
    Optional<RefreshToken> findByToken(String token);

    @org.springframework.data.jpa.repository.Query(value = "SELECT id FROM users WHERE id = :userId FOR UPDATE", nativeQuery = true)
    UUID lockUser(@org.springframework.data.repository.query.Param("userId") UUID userId);

    @Modifying
    @org.springframework.data.jpa.repository.Query("UPDATE RefreshToken t SET t.revoked = true WHERE t.user = :user AND t.revoked = false")
    int revokeAllByUser(@org.springframework.data.repository.query.Param("user") User user);

    @Modifying
    int deleteByUser(User user);
}
