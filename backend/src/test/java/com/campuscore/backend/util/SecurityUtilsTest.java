package com.campuscore.backend.util;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class SecurityUtilsTest {

    @Test
    @DisplayName("Hashing null token returns null")
    void hashToken_NullInput_ReturnsNull() {
        assertNull(SecurityUtils.hashToken(null));
    }

    @Test
    @DisplayName("Hashing token returns deterministic 64-char hex SHA-256 hash")
    void hashToken_ValidInput_ReturnsExpectedHash() {
        String rawToken = "550e8400-e29b-41d4-a716-446655440000";
        String hash1 = SecurityUtils.hashToken(rawToken);
        String hash2 = SecurityUtils.hashToken(rawToken);

        assertNotNull(hash1);
        assertEquals(64, hash1.length());
        assertEquals(hash1, hash2);
        assertTrue(hash1.matches("^[0-9a-f]{64}$"));
    }

    @Test
    @DisplayName("Different raw tokens produce distinct hashes")
    void hashToken_DistinctInputs_ProduceDistinctHashes() {
        String hashA = SecurityUtils.hashToken("token-a");
        String hashB = SecurityUtils.hashToken("token-b");

        assertNotEquals(hashA, hashB);
    }
}

