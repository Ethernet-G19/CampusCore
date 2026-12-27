package com.campuscore.backend.security;

import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.Role;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class JwtServiceTest {

    private JwtService jwtService;

    // 256-bit hex test key
    private final String secretKey = "3cfa76ef14937c1c0ea519f8fc057a80fcd04a7420f8e8bcd0a7567c272e007b";
    private final long expirationMs = 900000; // 15 mins

    private User testUser;

    @BeforeEach
    void setUp() {
        jwtService = new JwtService();
        ReflectionTestUtils.setField(jwtService, "secretKey", secretKey);
        ReflectionTestUtils.setField(jwtService, "jwtExpiration", expirationMs);

        testUser = new User();
        testUser.setEmail("admin@campuscore.com");
        testUser.setFirstName("Admin");
        testUser.setLastName("User");
        testUser.setRole(Role.SYSTEM_ADMIN);
        testUser.setActivated(true);
    }

    @Test
    @DisplayName("Generate token should contain correct subject")
    void generateToken_ShouldExtractCorrectUsername() {
        String token = jwtService.generateToken(testUser);

        assertNotNull(token);
        assertFalse(token.isBlank());

        String username = jwtService.extractUsername(token);
        assertEquals("admin@campuscore.com", username);
    }

    @Test
    @DisplayName("Generated token should be valid for the same user")
    void isTokenValid_ShouldReturnTrueForMatchingUser() {
        String token = jwtService.generateToken(testUser);

        boolean isValid = jwtService.isTokenValid(token, testUser);
        assertTrue(isValid);
    }

    @Test
    @DisplayName("Token should be invalid for a different user")
    void isTokenValid_ShouldReturnFalseForDifferentUser() {
        String token = jwtService.generateToken(testUser);

        User anotherUser = new User();
        anotherUser.setEmail("other@campuscore.com");

        boolean isValid = jwtService.isTokenValid(token, anotherUser);
        assertFalse(isValid);
    }

    @Test
    @DisplayName("Generate token with extra claims should preserve claims")
    void generateToken_WithExtraClaims_ShouldExtractClaim() {
        Map<String, Object> claims = Map.of("role", "SYSTEM_ADMIN", "customId", 12345);
        String token = jwtService.generateToken(claims, testUser);

        String role = jwtService.extractClaim(token, c -> c.get("role", String.class));
        assertEquals("SYSTEM_ADMIN", role);
    }

    @Test
    @DisplayName("Configured expiration below fifteen minutes is clamped")
    void generateToken_ClampsShortExpirationToFifteenMinutes() {
        ReflectionTestUtils.setField(jwtService, "jwtExpiration", 60_000L);
        String token = jwtService.generateToken(testUser);

        java.util.Date issuedAt = jwtService.extractClaim(token, io.jsonwebtoken.Claims::getIssuedAt);
        java.util.Date expiresAt = jwtService.extractClaim(token, io.jsonwebtoken.Claims::getExpiration);
        assertTrue(expiresAt.getTime() - issuedAt.getTime() >= 899_000L);
    }

    @Test
    @DisplayName("Negative configured expiration is clamped and token remains valid")
    void isTokenValid_NegativeExpiration_ShouldBeClamped() {
        ReflectionTestUtils.setField(jwtService, "jwtExpiration", -1000L);
        String token = jwtService.generateToken(testUser);
        ReflectionTestUtils.setField(jwtService, "jwtExpiration", expirationMs);
        assertTrue(jwtService.isTokenValid(token, testUser));
    }
}

