package com.campuscore.backend.integration;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import static org.junit.jupiter.api.Assertions.*;

class BookingPostgresSafetyTest {
    @Test
    void acceptsExplicitUuidNamedT8bDatabase() {
        assertDoesNotThrow(() -> BookingPostgresTestDatabase.requireUrl(
                "jdbc:postgresql://127.0.0.1:55432/campuscore_t8b_0123456789abcdef0123456789abcdef_test"));
    }
    @ParameterizedTest
    @ValueSource(strings = {"jdbc:postgresql://127.0.0.1:5432/campuscore_t8a_dev",
            "jdbc:postgresql://127.0.0.1:5432/campuscore_noticeboard_test",
            "jdbc:postgresql://127.0.0.1:5432/campuscore", "jdbc:postgresql://127.0.0.1:5432/postgres",
            "jdbc:postgresql://127.0.0.1:5432/campuscore_t8b_test", "jdbc:postgresql://remote.example:5432/campuscore_t8b_0123456789abcdef0123456789abcdef_test",
            "jdbc:postgresql://127.0.0.1:5432/campuscore_t8b_0123456789abcdef0123456789abcdef_test?currentSchema=public",
            "jdbc:postgresql://user:secret@127.0.0.1:5432/campuscore_t8b_0123456789abcdef0123456789abcdef_test",
            "jdbc:postgresql://127.0.0.1/campuscore_t8b_0123456789abcdef0123456789abcdef_test", "jdbc:h2:mem:test"})
    void rejectsExistingSharedAndAmbiguousTargets(String url) {
        assertThrows(IllegalArgumentException.class, () -> BookingPostgresTestDatabase.requireUrl(url));
    }
}
