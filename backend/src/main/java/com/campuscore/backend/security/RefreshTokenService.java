package com.campuscore.backend.security;

import com.campuscore.backend.entity.RefreshToken;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.exception.TokenRefreshException;
import com.campuscore.backend.repository.RefreshTokenRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

@Service
public class RefreshTokenService {

    @Value("${application.security.jwt.refresh-token.expiration}")
    private long refreshTokenDurationMs;

    private final RefreshTokenRepository refreshTokenRepository;

    public RefreshTokenService(RefreshTokenRepository refreshTokenRepository) {
        this.refreshTokenRepository = refreshTokenRepository;
    }

    public Optional<RefreshToken> findByToken(String token) {
        return refreshTokenRepository.findByToken(com.campuscore.backend.util.SecurityUtils.hashToken(token));
    }

    @Transactional
    public RefreshToken createRefreshToken(User user) {
        if (!user.isEnabled()) {
            throw new IllegalArgumentException("Cannot issue refresh tokens for an inactive user");
        }
        refreshTokenRepository.lockUser(user.getId());
        refreshTokenRepository.revokeAllByUser(user);
        String rawToken = UUID.randomUUID().toString();

        RefreshToken refreshToken = new RefreshToken();
        refreshToken.setUser(user);
        refreshToken.setToken(com.campuscore.backend.util.SecurityUtils.hashToken(rawToken));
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
    public void revokeAllUserTokens(User user) {
        refreshTokenRepository.lockUser(user.getId());
        refreshTokenRepository.revokeAllByUser(user);
    }
}
