package com.campuscore.backend.integration;

import org.springframework.test.context.DynamicPropertyRegistry;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.SecureRandom;
import java.sql.DriverManager;
import java.util.Base64;

/** Fails closed unless the server is the marked temporary T8B cluster and the database is empty. */
final class BookingPostgresTestDatabase {
    private BookingPostgresTestDatabase() {}

    static void requireUrl(String url) {
        if (url == null || !url.startsWith("jdbc:postgresql://")) throw new IllegalArgumentException("Explicit T8B test URL required");
        URI uri = URI.create(url.substring(5));
        if (!"127.0.0.1".equals(uri.getHost()) || uri.getPort() < 1 || uri.getUserInfo() != null
                || uri.getQuery() != null || uri.getFragment() != null || uri.getPath() == null
                || !uri.getPath().matches("/campuscore_t8b_[0-9a-f]{32}_test")) {
            throw new IllegalArgumentException("Use a new loopback UUID-named T8B test database without URL parameters or credentials");
        }
    }

    static void configure(DynamicPropertyRegistry properties) throws Exception {
        String url = setting("T8B_TEST_DB_URL");
        requireUrl(url);
        String user = setting("T8B_TEST_DB_USERNAME");
        String password = setting("T8B_TEST_DB_PASSWORD");
        Path cluster = Path.of(setting("T8B_TEST_PGDATA")).toRealPath();
        if (!cluster.getParent().getParent().equals(Path.of("/tmp").toRealPath())
                || !cluster.getParent().getFileName().toString().startsWith("campuscore-t8b-")
                || !cluster.getFileName().toString().equals("postgres-data")) {
            throw new IllegalArgumentException("Use a newly initialized temporary T8B cluster");
        }
        String database = URI.create(url.substring(5)).getPath().substring(1);
        if (!Files.readString(cluster.resolve("t8b-disposable-database")).trim().equals(database)) {
            throw new IllegalArgumentException("Disposable cluster marker does not match this database");
        }
        try (var connection = DriverManager.getConnection(url, user, password); var sql = connection.createStatement()) {
            try (var result = sql.executeQuery("SHOW data_directory")) {
                result.next();
                if (!Path.of(result.getString(1)).toRealPath().equals(cluster)) {
                    throw new IllegalArgumentException("Server is not the designated disposable T8B cluster");
                }
            }
            try (var result = sql.executeQuery("SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")) {
                result.next();
                if (result.getInt(1) != 0) throw new IllegalArgumentException("Refusing to migrate a nonempty database; create a new test database");
            }
        }
        properties.add("spring.datasource.url", () -> url);
        properties.add("spring.datasource.username", () -> user);
        properties.add("spring.datasource.password", () -> password);
        properties.add("spring.flyway.enabled", () -> true);
        properties.add("spring.flyway.clean-disabled", () -> true);
        properties.add("spring.flyway.baseline-on-migrate", () -> false);
        properties.add("spring.flyway.validate-on-migrate", () -> true);
        properties.add("spring.jpa.hibernate.ddl-auto", () -> "validate");
        byte[] key = new byte[64]; new SecureRandom().nextBytes(key);
        String secret = Base64.getEncoder().encodeToString(key);
        properties.add("application.security.jwt.secret-key", () -> secret);
    }

    private static String setting(String key) {
        String value = System.getenv(key);
        if (value == null || value.isBlank()) throw new IllegalArgumentException("Set " + key + " explicitly");
        return value;
    }
}
