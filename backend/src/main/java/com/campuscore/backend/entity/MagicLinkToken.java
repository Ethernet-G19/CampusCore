package com.campuscore.backend.entity;

import com.campuscore.backend.enums.Role;
import jakarta.persistence.*;

import java.time.Instant;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;

@Entity
@Table(name = "magic_link_tokens",
        uniqueConstraints = {
                @UniqueConstraint(name = "uq_magic_link_token_hash", columnNames = "token_hash")
        })
public class MagicLinkToken {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "id", nullable = false, updatable = false)
    private UUID id;

    @Column(name = "token_hash", nullable = false, unique = true, length = 64)
    private String tokenHash;

    @Transient
    private String rawToken;

    @Column(name = "email", nullable = false, length = 255)
    private String email;

    @Enumerated(EnumType.STRING)
    @Column(name = "assigned_role", nullable = false, length = 30)
    private Role assignedRole;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "faculty_id")
    private Faculty faculty;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "batch_id")
    private Batch batch;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Column(name = "is_used", nullable = false)
    private boolean isUsed = false;

    public MagicLinkToken() {
    }

    @PrePersist
    protected void onCreate() {
        this.createdAt = Instant.now();
        if (this.email != null) {
            this.email = this.email.trim().toLowerCase(Locale.ROOT);
        }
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

    public String getEmail() { return email; }

    public void setEmail(String email) {
        this.email = email != null ? email.trim().toLowerCase(Locale.ROOT) : null;
    }

    public Role getAssignedRole() { return assignedRole; }

    public void setAssignedRole(Role assignedRole) { this.assignedRole = assignedRole; }

    public Faculty getFaculty() { return faculty; }

    public void setFaculty(Faculty faculty) { this.faculty = faculty; }

    public Batch getBatch() { return batch; }

    public void setBatch(Batch batch) { this.batch = batch; }

    public Instant getCreatedAt() { return createdAt; }

    public Instant getExpiresAt() { return expiresAt; }

    public void setExpiresAt(Instant expiresAt) { this.expiresAt = expiresAt; }

    public boolean isUsed() { return isUsed; }

    public void setUsed(boolean used) { isUsed = used; }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (o == null || getClass() != o.getClass()) return false;
        MagicLinkToken that = (MagicLinkToken) o;
        return Objects.equals(id, that.id);
    }

    @Override
    public int hashCode() {
        return Objects.hash(id);
    }
}
