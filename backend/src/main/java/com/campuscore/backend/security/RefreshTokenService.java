package com.campuscore.backend.security;

import com.campuscore.backend.entity.RefreshToken;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.exception.TokenRefreshException;
import com.campuscore.backend.repository.RefreshTokenRepository;
import com.campuscore.backend.util.SecurityUtils;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Base64;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Optional;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

@Service
public class RefreshTokenService {

    @Value("${application.security.jwt.refresh-token.expiration}")
    private long refreshTokenDurationMs;

    @Value("${application.security.jwt.refresh-token.replay-grace-ms:30000}")
    private long refreshTokenReplayGraceMs;

    @Value("${application.security.jwt.secret-key}")
    private String jwtSecretKey;

    private final RefreshTokenRepository refreshTokenRepository;

    public RefreshTokenService(RefreshTokenRepository refreshTokenRepository) {
        this.refreshTokenRepository = refreshTokenRepository;
    }

    public Optional<RefreshToken> findByToken(String rawToken) {
        return refreshTokenRepository.findByTokenHash(resolveTokenHash(rawToken));
    }

    public Optional<RefreshToken> findByTokenHash(String tokenHash) {
        return refreshTokenRepository.findByTokenHash(tokenHash);
    }

    @Transactional
    public RefreshToken rotateRefreshToken(String rawToken) {
        String tokenHash = resolveTokenHash(rawToken);
        UUID userId = refreshTokenRepository.findUserIdByTokenHash(tokenHash)
                .orElseThrow(() -> new TokenRefreshException("redacted", "Refresh token is invalid."));

        refreshTokenRepository.lockUser(userId);
        RefreshToken currentToken = refreshTokenRepository.findForUpdateByTokenHash(tokenHash)
                .orElseThrow(() -> new TokenRefreshException("redacted", "Refresh token is invalid."));
        if (currentToken.isRevoked() && currentToken.getReplacedByTokenHash() != null
                && currentToken.getReplacedAt() != null
                && currentToken.getReplacedAt().plusMillis(refreshTokenReplayGraceMs).isAfter(Instant.now())) {
            RefreshToken successor = refreshTokenRepository
                    .findReplayForUpdateByTokenHash(currentToken.getReplacedByTokenHash())
                    .orElseThrow(() -> new TokenRefreshException("redacted", "Refresh token is invalid."));
            verifyExpiration(successor);
            String replayToken = deriveSuccessorToken(rawToken, currentToken.getReplacedAt());
            if (!MessageDigest.isEqual(
                    SecurityUtils.hashToken(replayToken).getBytes(StandardCharsets.US_ASCII),
                    successor.getTokenHash().getBytes(StandardCharsets.US_ASCII))) {
                throw new TokenRefreshException("redacted", "Refresh token is invalid.");
            }
            successor.setRawToken(replayToken);
            return successor;
        }
        verifyExpiration(currentToken);
        Instant replacedAt = Instant.now().truncatedTo(ChronoUnit.MILLIS);
        String successorRawToken = deriveSuccessorToken(rawToken, replacedAt);
        RefreshToken successor = createRefreshToken(currentToken.getUser(), successorRawToken);
        currentToken.setRevoked(true);
        currentToken.setReplacedByTokenHash(successor.getTokenHash());
        currentToken.setReplacedAt(replacedAt);
        refreshTokenRepository.save(currentToken);
        return successor;
    }

    @Transactional
    public RefreshToken createRefreshToken(User user) {
        return createRefreshToken(user, UUID.randomUUID().toString());
    }

    private RefreshToken createRefreshToken(User user, String rawToken) {
        if (!user.isEnabled()) {
            throw new IllegalArgumentException("Cannot issue refresh tokens for an inactive user");
        }

        refreshTokenRepository.lockUser(user.getId());
        refreshTokenRepository.revokeAllByUser(user);

        RefreshToken refreshToken = new RefreshToken();
        refreshToken.setUser(user);
        refreshToken.setTokenHash(SecurityUtils.hashToken(rawToken));
        refreshToken.setRawToken(rawToken);
        refreshToken.setExpiryDate(Instant.now().plusMillis(refreshTokenDurationMs));
        refreshToken.setRevoked(false);
        return refreshTokenRepository.save(refreshToken);
    }

    public RefreshToken verifyExpiration(RefreshToken token) {
        if (token.isRevoked() || !token.getExpiryDate().isAfter(Instant.now())
                || token.getUser() == null || !token.getUser().isEnabled()) {
            token.setRevoked(true);
            refreshTokenRepository.save(token);
            throw new TokenRefreshException("redacted",
                    "Refresh token has expired or been revoked. Please sign in again.");
        }
        return token;
    }

    @Transactional
    public void revokeToken(String rawToken) {
        String hash = SecurityUtils.hashToken(rawToken);
        refreshTokenRepository.findUserIdByTokenHash(hash).ifPresent(userId -> {
            refreshTokenRepository.lockUser(userId);
            refreshTokenRepository.findForUpdateByTokenHash(hash).ifPresent(token -> {
                token.setRevoked(true);
                refreshTokenRepository.save(token);
                String successorHash = token.getReplacedByTokenHash();
                Set<String> visited = new HashSet<>();
                while (successorHash != null && visited.add(successorHash)) {
                    RefreshToken successor = refreshTokenRepository.findForUpdateByTokenHash(successorHash).orElse(null);
                    if (successor == null) break;
                    successor.setRevoked(true);
                    refreshTokenRepository.save(successor);
                    successorHash = successor.getReplacedByTokenHash();
                }
            });
        });
    }

    @Transactional
    public void revokeAllUserTokens(User user) {
        refreshTokenRepository.lockUser(user.getId());
        refreshTokenRepository.revokeAllByUser(user);
    }

    private String resolveTokenHash(String rawToken) {
        return SecurityUtils.hashToken(rawToken);
    }

    private String deriveSuccessorToken(String oldRawToken, Instant replacedAt) {
        try {
            byte[] key = Base64.getDecoder().decode(jwtSecretKey);
            Mac hmac = Mac.getInstance("HmacSHA256");
            hmac.init(new SecretKeySpec(key, "HmacSHA256"));
            String material = oldRawToken + ":" + replacedAt.toEpochMilli();
            return Base64.getUrlEncoder().withoutPadding()
                    .encodeToString(hmac.doFinal(material.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception ex) {
            throw new IllegalStateException("Refresh token rotation is unavailable.", ex);
        }
    }
}
