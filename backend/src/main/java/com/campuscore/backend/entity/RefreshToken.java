package com.campuscore.backend.entity;

import jakarta.persistence.*;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

@Entity
@Table(name = "refresh_tokens",
        uniqueConstraints = {
                @UniqueConstraint(name = "uq_refresh_token_hash", columnNames = "token_hash")
        })
public class RefreshToken {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "id", nullable = false, updatable = false)
    private UUID id;

    @Column(name = "token_hash", nullable = false, unique = true, length = 64)
    private String tokenHash;

    @Transient
    private String rawToken;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(name = "expiry_date", nullable = false)
    private Instant expiryDate;

    @Column(name = "revoked", nullable = false)
    private boolean revoked = false;

    @Column(name = "replaced_by_token_hash", length = 64)
    private String replacedByTokenHash;

    @Column(name = "replaced_at")
    private Instant replacedAt;

    public RefreshToken() {
    }

    public UUID getId() { return id; }

    public void setId(UUID id) { this.id = id; }

    public String getTokenHash() { return tokenHash; }

    public void setTokenHash(String tokenHash) { this.tokenHash = tokenHash; }

    /**
     * Backward-compatible alias for tokenHash.
     */
    public String getToken() { return tokenHash; }

    public void setToken(String token) { this.tokenHash = token; }

    public String getRawToken() { return rawToken; }

    public void setRawToken(String rawToken) { this.rawToken = rawToken; }

    public User getUser() { return user; }

    public void setUser(User user) { this.user = user; }

    public Instant getExpiryDate() { return expiryDate; }

    public void setExpiryDate(Instant expiryDate) { this.expiryDate = expiryDate; }

    public boolean isRevoked() { return revoked; }

    public void setRevoked(boolean revoked) { this.revoked = revoked; }

    public String getReplacedByTokenHash() { return replacedByTokenHash; }

    public void setReplacedByTokenHash(String replacedByTokenHash) {
        this.replacedByTokenHash = replacedByTokenHash;
    }

    public Instant getReplacedAt() { return replacedAt; }

    public void setReplacedAt(Instant replacedAt) { this.replacedAt = replacedAt; }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (o == null || getClass() != o.getClass()) return false;
        RefreshToken that = (RefreshToken) o;
        return Objects.equals(id, that.id);
    }

    @Override
    public int hashCode() {
        return Objects.hash(id);
    }
}
