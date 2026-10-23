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
    @DisplayName("Expired token should be invalid")
    void isTokenValid_ExpiredToken_ShouldReturnFalse() {
        // Set expiration to negative value so it is already expired
        ReflectionTestUtils.setField(jwtService, "jwtExpiration", -1000L);
        String expiredToken = jwtService.generateToken(testUser);

        // Reset to normal expiration for validation check
        ReflectionTestUtils.setField(jwtService, "jwtExpiration", expirationMs);

        // JJWT parses expired claims throwing ExpiredJwtException when validating
        assertThrows(Exception.class, () -> jwtService.isTokenValid(expiredToken, testUser));
    }
}

