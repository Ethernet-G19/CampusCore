package com.campuscore.backend.integration;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

class NoticePostgresSafetyTest {

    @ParameterizedTest
    @ValueSource(strings = {
            "jdbc:postgresql://localhost:5432/campuscore_noticeboard_test",
            "jdbc:postgresql://127.0.0.1:55432/campuscore_noticeboard_test",
            "jdbc:postgresql://[::1]:5432/campuscore_noticeboard_test"
    })
    void acceptsExplicitLocalTestDatabase(String url) {
        assertDoesNotThrow(() -> NoticePostgresIntegrationTest.requireLocalTestDatabase(url));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "jdbc:postgresql://localhost:5432/campuscore",
            "jdbc:postgresql://localhost:5432/postgres",
            "jdbc:postgresql://database.example:5432/campuscore_test",
            "jdbc:postgresql://localhost:5432/campuscore_test?currentSchema=public",
            "jdbc:postgresql://localhost:5432/campuscore_test?host=database.example",
            "jdbc:postgresql://user:password@localhost:5432/campuscore_test",
            "jdbc:postgresql:///campuscore_test",
            "jdbc:postgresql://localhost:5432/campuscore_test#fragment",
            "jdbc:postgresql:campuscore_test",
            "jdbc:h2:mem:campuscore_test"
    })
    void rejectsUnsafeOrAmbiguousDatabaseTargets(String url) {
        assertThrows(IllegalArgumentException.class, () -> NoticePostgresIntegrationTest.requireLocalTestDatabase(url));
    }
}
