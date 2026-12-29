package com.campuscore.backend.security;

import com.campuscore.backend.entity.RefreshToken;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.exception.TokenRefreshException;
import com.campuscore.backend.repository.RefreshTokenRepository;
import com.campuscore.backend.util.SecurityUtils;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.Base64;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class RefreshTokenServiceTest {

    private RefreshTokenRepository repository;
    private RefreshTokenService service;
    private User user;

    @BeforeEach
    void setUp() {
        repository = mock(RefreshTokenRepository.class);
        service = new RefreshTokenService(repository);
        ReflectionTestUtils.setField(service, "refreshTokenDurationMs", 604800000L);
        ReflectionTestUtils.setField(service, "jwtSecretKey",
                Base64.getEncoder().encodeToString("a-long-test-key-for-hmac-rotation".getBytes()));
        user = new User();
        user.setId(UUID.randomUUID());
        user.setActivated(true);
    }

    @Test
    void rotationLocksUserRevokesPreviousTokensAndStoresOnlyHash() {
        when(repository.save(any(RefreshToken.class))).thenAnswer(call -> call.getArgument(0));

        RefreshToken token = service.createRefreshToken(user);

        assertEquals(SecurityUtils.hashToken(token.getRawToken()), token.getTokenHash());
        assertNotEquals(token.getRawToken(), token.getTokenHash());
        assertTrue(token.getExpiryDate().isAfter(Instant.now()));
        InOrder order = inOrder(repository);
        order.verify(repository).lockUser(user.getId());
        order.verify(repository).revokeAllByUser(user);
        order.verify(repository).save(token);
    }

    @Test
    void lookupHashesRawBearerToken() {
        String rawToken = "bearer-secret";
        service.findByToken(rawToken);

        verify(repository).findByTokenHash(SecurityUtils.hashToken(rawToken));
    }

    @Test
    void rotationRechecksTokenAfterLockingUser() {
        String rawToken = "refresh-token";
        String tokenHash = SecurityUtils.hashToken(rawToken);
        RefreshToken currentToken = token();
        RefreshToken rotatedToken = new RefreshToken();
        rotatedToken.setRawToken("rotated-refresh-token");
        when(repository.findUserIdByTokenHash(tokenHash)).thenReturn(Optional.of(user.getId()));
        when(repository.findForUpdateByTokenHash(tokenHash)).thenReturn(Optional.of(currentToken));
        when(repository.save(any(RefreshToken.class))).thenReturn(rotatedToken);

        RefreshToken result = service.rotateRefreshToken(rawToken);

        assertSame(rotatedToken, result);
        InOrder order = inOrder(repository);
        order.verify(repository).findUserIdByTokenHash(tokenHash);
        order.verify(repository).lockUser(user.getId());
        order.verify(repository).findForUpdateByTokenHash(tokenHash);
        order.verify(repository).lockUser(user.getId());
        order.verify(repository).revokeAllByUser(user);
        verify(repository, times(2)).save(any(RefreshToken.class));
    }

    @Test
    void rotationRejectsARefreshTokenRevokedByAConcurrentRequest() {
        String rawToken = "already-rotated";
        String tokenHash = SecurityUtils.hashToken(rawToken);
        RefreshToken revokedToken = token();
        revokedToken.setRevoked(true);
        when(repository.findUserIdByTokenHash(tokenHash)).thenReturn(Optional.of(user.getId()));
        when(repository.findForUpdateByTokenHash(tokenHash)).thenReturn(Optional.of(revokedToken));

        assertThrows(TokenRefreshException.class, () -> service.rotateRefreshToken(rawToken));
        verify(repository).lockUser(user.getId());
        verify(repository, never()).revokeAllByUser(any(User.class));
    }

    @Test
    void duplicateRotationWithinGraceReturnsSameRawSuccessorWithoutExposingStoredHash() {
        String rawToken = "already-rotated-once";
        String oldHash = SecurityUtils.hashToken(rawToken);
        RefreshToken old = token();
        ReflectionTestUtils.setField(service, "refreshTokenReplayGraceMs", 30000L);
        when(repository.findUserIdByTokenHash(oldHash)).thenReturn(Optional.of(user.getId()));
        when(repository.findForUpdateByTokenHash(oldHash)).thenReturn(Optional.of(old));
        when(repository.save(any(RefreshToken.class))).thenAnswer(call -> call.getArgument(0));

        RefreshToken firstResult = service.rotateRefreshToken(rawToken);
        String originalSuccessorRaw = firstResult.getRawToken();
        String persistedHash = firstResult.getTokenHash();
        when(repository.findReplayForUpdateByTokenHash(persistedHash)).thenReturn(Optional.of(firstResult));

        RefreshToken replayResult = service.rotateRefreshToken(rawToken);

        assertEquals(originalSuccessorRaw, replayResult.getRawToken());
        assertEquals(SecurityUtils.hashToken(replayResult.getRawToken()), persistedHash);
        assertNotEquals(persistedHash, replayResult.getRawToken());
        assertFalse(replayResult.getRawToken().matches("(?i)[0-9a-f]{64}"));
        verify(repository, times(1)).revokeAllByUser(user);
    }

    @Test
    void revocationUsesUserLockAndBulkUpdate() {
        service.revokeAllUserTokens(user);

        InOrder order = inOrder(repository);
        order.verify(repository).lockUser(user.getId());
        order.verify(repository).revokeAllByUser(user);
    }

    @Test
    void acceptsActiveToken() {
        RefreshToken token = token();

        assertSame(token, service.verifyExpiration(token));
    }

    @Test
    void rejectsExpiredTokenAndRevokesIt() {
        RefreshToken token = token();
        token.setExpiryDate(Instant.now().minusSeconds(1));

        assertThrows(TokenRefreshException.class, () -> service.verifyExpiration(token));
        assertTrue(token.isRevoked());
        verify(repository).save(token);
    }

    @Test
    void rejectsAlreadyRevokedToken() {
        RefreshToken token = token();
        token.setRevoked(true);

        assertThrows(TokenRefreshException.class, () -> service.verifyExpiration(token));
        verify(repository).save(token);
    }

    @Test
    void rejectsTokensForInactiveUsers() {
        RefreshToken token = token();
        user.setActivated(false);

        assertThrows(TokenRefreshException.class, () -> service.verifyExpiration(token));
        assertThrows(IllegalArgumentException.class, () -> service.createRefreshToken(user));
    }

    private RefreshToken token() {
        RefreshToken token = new RefreshToken();
        token.setUser(user);
        token.setTokenHash("hashed-value");
        token.setExpiryDate(Instant.now().plusSeconds(60));
        return token;
    }
}
