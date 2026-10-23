package com.campuscore.backend.security;

import com.campuscore.backend.entity.RefreshToken;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.exception.TokenRefreshException;
import com.campuscore.backend.repository.RefreshTokenRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class RefreshTokenServiceTest {

    @Mock
    private RefreshTokenRepository refreshTokenRepository;

    @InjectMocks
    private RefreshTokenService refreshTokenService;

    private User testUser;
    private final long refreshTokenDurationMs = 604800000L; // 7 days

    @BeforeEach
    void setUp() {
        ReflectionTestUtils.setField(refreshTokenService, "refreshTokenDurationMs", refreshTokenDurationMs);

        testUser = new User();
        testUser.setId(UUID.randomUUID());
        testUser.setEmail("test@campuscore.com");
    }

    @Test
    @DisplayName("Create refresh token should revoke existing user token and save new token")
    void createRefreshToken_ShouldRotateExistingAndCreateNew() {
        RefreshToken existingToken = new RefreshToken();
        existingToken.setToken("old-token");
        existingToken.setRevoked(false);
        existingToken.setUser(testUser);

        when(refreshTokenRepository.findByUser(testUser)).thenReturn(Optional.of(existingToken));
        when(refreshTokenRepository.save(any(RefreshToken.class))).thenAnswer(invocation -> invocation.getArgument(0));

        RefreshToken newToken = refreshTokenService.createRefreshToken(testUser);

        assertNotNull(newToken);
        assertNotNull(newToken.getToken());
        assertFalse(newToken.isRevoked());
        assertEquals(testUser, newToken.getUser());
        assertTrue(newToken.getExpiryDate().isAfter(Instant.now()));

        // Old token should be marked revoked
        assertTrue(existingToken.isRevoked());
        verify(refreshTokenRepository, times(2)).save(any(RefreshToken.class));
    }

    @Test
    @DisplayName("Verify expiration should succeed for active non-expired token")
    void verifyExpiration_ValidToken_ShouldReturnToken() {
        RefreshToken token = new RefreshToken();
        token.setToken("valid-token");
        token.setRevoked(false);
        token.setExpiryDate(Instant.now().plusSeconds(3600));

        RefreshToken verified = refreshTokenService.verifyExpiration(token);
        assertSame(token, verified);
        assertFalse(verified.isRevoked());
    }

    @Test
    @DisplayName("Verify expiration should throw TokenRefreshException when token is expired")
    void verifyExpiration_ExpiredToken_ShouldThrowException() {
        RefreshToken token = new RefreshToken();
        token.setToken("expired-token");
        token.setRevoked(false);
        token.setExpiryDate(Instant.now().minusSeconds(3600));

        assertThrows(TokenRefreshException.class, () -> refreshTokenService.verifyExpiration(token));
        assertTrue(token.isRevoked());
        verify(refreshTokenRepository).save(token);
    }

    @Test
    @DisplayName("Verify expiration should throw TokenRefreshException when token is revoked")
    void verifyExpiration_RevokedToken_ShouldThrowException() {
        RefreshToken token = new RefreshToken();
        token.setToken("revoked-token");
        token.setRevoked(true);
        token.setExpiryDate(Instant.now().plusSeconds(3600));

        assertThrows(TokenRefreshException.class, () -> refreshTokenService.verifyExpiration(token));
        verify(refreshTokenRepository).save(token);
    }

    @Test
    @DisplayName("Revoke all user tokens should mark user's token as revoked")
    void revokeAllUserTokens_ShouldRevokeTokenIfExists() {
        RefreshToken token = new RefreshToken();
        token.setRevoked(false);

        when(refreshTokenRepository.findByUser(testUser)).thenReturn(Optional.of(token));

        refreshTokenService.revokeAllUserTokens(testUser);

        assertTrue(token.isRevoked());
        verify(refreshTokenRepository).save(token);
    }
}

