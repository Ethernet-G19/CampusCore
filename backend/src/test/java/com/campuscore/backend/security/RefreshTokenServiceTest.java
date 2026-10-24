package com.campuscore.backend.security;

import com.campuscore.backend.entity.*;
import com.campuscore.backend.repository.RefreshTokenRepository;
import com.campuscore.backend.exception.TokenRefreshException;
import com.campuscore.backend.util.SecurityUtils;
import org.junit.jupiter.api.*;
import org.mockito.*;
import org.springframework.test.util.ReflectionTestUtils;
import java.time.Instant;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class RefreshTokenServiceTest {
    RefreshTokenRepository repository;
    RefreshTokenService service;
    User user;
    @BeforeEach void setup() {
        repository = mock(RefreshTokenRepository.class);
        service = new RefreshTokenService(repository);
        ReflectionTestUtils.setField(service, "refreshTokenDurationMs", 604800000L);
        user = new User(); user.setId(UUID.randomUUID()); user.setActivated(true);
    }
    @Test void rotationLocksUserAndRevokesAllBeforeSavingHash() {
        when(repository.save(any())).thenAnswer(call -> call.getArgument(0));
        RefreshToken token = service.createRefreshToken(user);
        assertEquals(SecurityUtils.hashToken(token.getRawToken()), token.getToken());
        assertNotEquals(token.getRawToken(), token.getToken());
        assertTrue(token.getExpiryDate().isAfter(Instant.now()));
        InOrder order = inOrder(repository);
        order.verify(repository).lockUser(user.getId());
        order.verify(repository).revokeAllByUser(user);
        order.verify(repository).save(token);
    }
    @Test void lookupHashesBearerToken() {
        service.findByToken("bearer-secret");
        verify(repository).findByToken(SecurityUtils.hashToken("bearer-secret"));
    }
    @Test void revocationHandlesMultipleRows() {
        when(repository.revokeAllByUser(user)).thenReturn(3);
        service.revokeAllUserTokens(user);
        verify(repository).revokeAllByUser(user);
    }
    RefreshToken token() {
        RefreshToken t = new RefreshToken(); t.setUser(user);
        t.setToken("hash"); t.setExpiryDate(Instant.now().plusSeconds(60)); return t;
    }
    @Test void acceptsActiveToken() { RefreshToken t=token(); assertSame(t,service.verifyExpiration(t)); }
    @Test void rejectsExpiredToken() {
        RefreshToken t=token(); t.setExpiryDate(Instant.now().minusSeconds(1));
        assertThrows(TokenRefreshException.class,()->service.verifyExpiration(t));
        assertTrue(t.isRevoked());
    }
    @Test void rejectsRevokedToken() {
        RefreshToken t=token(); t.setRevoked(true);
        assertThrows(TokenRefreshException.class,()->service.verifyExpiration(t));
    }
    @Test void rejectsDeactivatedUsers() {
        RefreshToken t=token(); user.setActivated(false);
        assertThrows(TokenRefreshException.class,()->service.verifyExpiration(t));
        assertThrows(IllegalArgumentException.class,()->service.createRefreshToken(user));
    }
}
