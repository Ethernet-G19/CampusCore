package com.campuscore.backend.integration;

import com.campuscore.backend.BackendApplication;
import com.campuscore.backend.repository.UserRepository;
import com.campuscore.backend.security.JwtService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import java.security.SecureRandom;
import java.sql.DriverManager;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Opt-in real PostgreSQL integration tests for Slot Matcher consent lifecycle, strict DTO validation,
 * updatedAt accuracy, and concurrent withdrawal vs search snapshot isolation.
 */
@EnabledIfEnvironmentVariable(named = "NOTICEBOARD_POSTGRES_TESTS", matches = "true")
@SpringBootTest(classes = BackendApplication.class, webEnvironment = SpringBootTest.WebEnvironment.MOCK,
        properties = {"spring.jpa.hibernate.ddl-auto=validate", "spring.flyway.clean-disabled=true",
                "spring.flyway.validate-on-migrate=true", "spring.flyway.baseline-on-migrate=false",
                "spring.flyway.create-schemas=false"})
@AutoConfigureMockMvc
class SlotMatcherPostgresIntegrationTest {

    private static final String SCHEMA = "slotmatcher_test_" + UUID.randomUUID().toString().replace("-", "");

    @DynamicPropertySource
    static void isolatedDatabase(DynamicPropertyRegistry properties) throws Exception {
        String url = requireSetting("NOTICEBOARD_TEST_DB_URL");
        String username = requireSetting("NOTICEBOARD_TEST_DB_USERNAME");
        String password = System.getenv("NOTICEBOARD_TEST_DB_PASSWORD");
        if (password == null) {
            throw new IllegalStateException("Set NOTICEBOARD_TEST_DB_PASSWORD explicitly.");
        }
        NoticePostgresIntegrationTest.requireLocalTestDatabase(url);
        try (var connection = DriverManager.getConnection(url, username, password);
             var statement = connection.createStatement()) {
            statement.execute("CREATE SCHEMA " + SCHEMA);
        }
        System.out.println("SlotMatcher PostgreSQL test schema retained: " + SCHEMA);
        properties.add("spring.datasource.url", () -> url + "?currentSchema=" + SCHEMA);
        properties.add("spring.datasource.username", () -> username);
        properties.add("spring.datasource.password", () -> password);
        properties.add("spring.flyway.enabled", () -> true);
        properties.add("spring.flyway.default-schema", () -> SCHEMA);
        properties.add("spring.flyway.schemas", () -> SCHEMA);
        properties.add("spring.jpa.properties.hibernate.default_schema", () -> SCHEMA);
        byte[] key = new byte[64];
        new SecureRandom().nextBytes(key);
        String secret = Base64.getEncoder().encodeToString(key);
        properties.add("application.security.jwt.secret-key", () -> secret);
    }

    private static String requireSetting(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) {
            throw new IllegalStateException("Set " + name + " explicitly before enabling PostgreSQL tests.");
        }
        return value;
    }

    @Autowired private UserRepository userRepository;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private MockMvc mvc;
    @Autowired private JwtService jwt;
    @Autowired private ObjectMapper json;

    private UUID facultyId;
    private UUID degreeId;
    private UUID batchId;
    private UUID otherBatchId;
    private final List<UUID> createdUserIds = new ArrayList<>();

    @BeforeEach
    void seedOrg() {
        facultyId = UUID.randomUUID();
        degreeId = UUID.randomUUID();
        batchId = UUID.randomUUID();
        otherBatchId = UUID.randomUUID();

        jdbc.update("INSERT INTO faculties(id, name) VALUES (?, ?)", facultyId, "Faculty-" + facultyId);
        jdbc.update("INSERT INTO degrees(id, name, faculty_id) VALUES (?, ?, ?)", degreeId, "Degree-" + degreeId, facultyId);
        jdbc.update("INSERT INTO batches(id, name, year, degree_id) VALUES (?, ?, ?, ?), (?, ?, ?, ?)",
                batchId, "Batch-A", "2026", degreeId,
                otherBatchId, "Batch-B", "2026", degreeId);
    }

    @AfterEach
    void cleanUp() {
        for (UUID userId : createdUserIds) {
            jdbc.update("DELETE FROM slot_matcher_consents WHERE user_id = ?", userId);
            jdbc.update("DELETE FROM user_busy_slots WHERE user_id = ?", userId);
            jdbc.update("DELETE FROM users WHERE id = ?", userId);
        }
        createdUserIds.clear();
        jdbc.update("DELETE FROM batches WHERE id IN (?, ?)", batchId, otherBatchId);
        jdbc.update("DELETE FROM degrees WHERE id = ?", degreeId);
        jdbc.update("DELETE FROM faculties WHERE id = ?", facultyId);
    }

    private UUID insertStudent(String prefix, UUID targetBatchId) {
        UUID id = UUID.randomUUID();
        createdUserIds.add(id);
        jdbc.update(
                "INSERT INTO users(id, email, first_name, last_name, role, is_activated, faculty_id, degree_id, batch_id, created_at, updated_at) " +
                        "VALUES (?, ?, 'Student', 'User', 'STUDENT', true, ?, ?, ?, now(), now())",
                id, prefix + "-" + id + "@test.invalid", facultyId, degreeId, targetBatchId);
        return id;
    }

    private String tokenFor(UUID userId) {
        var user = userRepository.findById(userId).orElseThrow();
        return jwt.generateToken(user);
    }

    @Test
    void firstTimeOptIn_andUpdatedAt_andSubsequentGetMatchPersistedState() throws Exception {
        UUID u1 = insertStudent("optin", batchId);
        String token = tokenFor(u1);

        // Initial GET returns consented=false, updatedAt=null
        String getInitial = mvc.perform(get("/api/v1/slot-matcher/consent")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertFalse(json.readTree(getInitial).get("consented").asBoolean());

        // First-time PUT must succeed with 200 and return persisted updatedAt
        String put1 = mvc.perform(put("/api/v1/slot-matcher/consent")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"consented\":true}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        JsonNode put1Node = json.readTree(put1);
        assertTrue(put1Node.get("consented").asBoolean());
        Instant put1UpdatedAt = Instant.parse(put1Node.get("updatedAt").asText());
        assertNotNull(put1UpdatedAt);

        // GET immediately matches PUT updatedAt
        String get1 = mvc.perform(get("/api/v1/slot-matcher/consent")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertEquals(put1UpdatedAt, Instant.parse(json.readTree(get1).get("updatedAt").asText()));

        // Brief pause then second PUT (withdrawal) must return the NEW updatedAt, not put1UpdatedAt
        Thread.sleep(5);
        String put2 = mvc.perform(put("/api/v1/slot-matcher/consent")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"consented\":false}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        JsonNode put2Node = json.readTree(put2);
        assertFalse(put2Node.get("consented").asBoolean());
        Instant put2UpdatedAt = Instant.parse(put2Node.get("updatedAt").asText());
        assertNotEquals(put1UpdatedAt, put2UpdatedAt);

        String get2 = mvc.perform(get("/api/v1/slot-matcher/consent")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertEquals(put2UpdatedAt, Instant.parse(json.readTree(get2).get("updatedAt").asText()));
    }

    @Test
    void concurrentFirstTimeConsentRequests_allReturn200WithSingleRow() throws Exception {
        UUID u1 = insertStudent("concurrent", batchId);
        String token = tokenFor(u1);
        int threads = 10;
        CountDownLatch ready = new CountDownLatch(threads);
        CountDownLatch go = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        try {
            List<Callable<Integer>> tasks = new ArrayList<>();
            for (int i = 0; i < threads; i++) {
                tasks.add(() -> {
                    ready.countDown();
                    assertTrue(go.await(10, TimeUnit.SECONDS));
                    return mvc.perform(put("/api/v1/slot-matcher/consent")
                                    .header("Authorization", "Bearer " + token)
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content("{\"consented\":true}"))
                            .andReturn().getResponse().getStatus();
                });
            }
            List<Future<Integer>> futures = new ArrayList<>();
            for (Callable<Integer> task : tasks) {
                futures.add(pool.submit(task));
            }
            assertTrue(ready.await(10, TimeUnit.SECONDS));
            go.countDown();
            for (Future<Integer> future : futures) {
                assertEquals(200, future.get(15, TimeUnit.SECONDS));
            }
        } finally {
            pool.shutdownNow();
        }
        Integer rowCount = jdbc.queryForObject(
                "SELECT COUNT(*) FROM slot_matcher_consents WHERE user_id = ?", Integer.class, u1);
        assertEquals(1, rowCount);
    }

    @Test
    void directSpringRejectsMalformedConsentPayloadsWith400() throws Exception {
        UUID u1 = insertStudent("strictdto", batchId);
        String token = tokenFor(u1);

        for (String badJson : List.of(
                "{\"consented\":\"true\"}",
                "{\"consented\":\"false\"}",
                "{\"consented\":1}",
                "{\"consented\":0}",
                "{\"consented\":\"\"}",
                "{\"consented\":null}",
                "{}"
        )) {
            mvc.perform(put("/api/v1/slot-matcher/consent")
                            .header("Authorization", "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(badJson))
                    .andExpect(status().isBadRequest());
        }
    }

    @Test
    void concurrentWithdrawalDuringSearchNeverReleasesTwoParticipantSchedule() throws Exception {
        UUID u1 = insertStudent("race1", batchId);
        UUID u2 = insertStudent("race2", batchId);
        UUID u3 = insertStudent("race3", batchId);
        UUID outsider = insertStudent("outsider", otherBatchId);

        String t1 = tokenFor(u1);
        String t2 = tokenFor(u2);
        String t3 = tokenFor(u3);
        String tOutsider = tokenFor(outsider);

        // u1 & u2 consent and have NO busy slots on Friday 09:00-11:00; u3 consents and IS busy Friday 09:00-11:00.
        // Thus whether 3 participants are included (blocked by u3) OR 2 participants remain (suppressed),
        // freeSlots MUST ALWAYS BE EMPTY and NEVER release a 120m window calculated from just 2 participants.
        for (String tok : List.of(t1, t2, t3)) {
            mvc.perform(put("/api/v1/slot-matcher/consent")
                            .header("Authorization", "Bearer " + tok)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"consented\":true}"))
                    .andExpect(status().isOk());
        }
        mvc.perform(post("/api/v1/slot-matcher/my-slots")
                        .header("Authorization", "Bearer " + t3)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"dayOfWeek\":5,\"startTime\":\"09:00\",\"endTime\":\"11:00\",\"zoneId\":\"Asia/Colombo\",\"isActive\":true}"))
                .andExpect(status().isCreated());

        // Cross-batch and unauthenticated checks
        mvc.perform(post("/api/v1/slot-matcher/search")
                        .header("Authorization", "Bearer " + tOutsider)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"batchId\":\"" + batchId + "\",\"from\":\"2026-11-20T03:30:00Z\",\"to\":\"2026-11-20T05:30:00Z\",\"minDurationMinutes\":30,\"zoneId\":\"Asia/Colombo\"}"))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/slot-matcher/search")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"from\":\"2026-11-20T03:30:00Z\",\"to\":\"2026-11-20T05:30:00Z\",\"minDurationMinutes\":30,\"zoneId\":\"Asia/Colombo\"}"))
                .andExpect(status().isUnauthorized());

        String searchBody = "{\"from\":\"2026-11-20T03:30:00Z\",\"to\":\"2026-11-20T05:30:00Z\",\"minDurationMinutes\":30,\"zoneId\":\"Asia/Colombo\"}";
        ExecutorService pool = Executors.newFixedThreadPool(4);
        AtomicInteger iterations = new AtomicInteger(0);
        try {
            Future<?> toggleFuture = pool.submit(() -> {
                try {
                    for (int i = 0; i < 30; i++) {
                        boolean next = (i % 2 == 1);
                        mvc.perform(put("/api/v1/slot-matcher/consent")
                                        .header("Authorization", "Bearer " + t3)
                                        .contentType(MediaType.APPLICATION_JSON)
                                        .content("{\"consented\":" + next + "}"))
                                .andExpect(status().isOk());
                    }
                } catch (Exception ex) {
                    throw new RuntimeException(ex);
                }
            });

            List<Future<?>> searchFutures = new ArrayList<>();
            for (int w = 0; w < 3; w++) {
                searchFutures.add(pool.submit(() -> {
                    try {
                        for (int i = 0; i < 30; i++) {
                            String body = mvc.perform(post("/api/v1/slot-matcher/search")
                                            .header("Authorization", "Bearer " + t1)
                                            .contentType(MediaType.APPLICATION_JSON)
                                            .content(searchBody))
                                    .andExpect(status().isOk())
                                    .andReturn().getResponse().getContentAsString();
                            JsonNode res = json.readTree(body);
                            assertEquals(0, res.get("freeSlots").size(),
                                    "Snapshot mismatch leaked two-participant free slots: " + body);
                            iterations.incrementAndGet();
                        }
                    } catch (Exception ex) {
                        throw new RuntimeException(ex);
                    }
                }));
            }

            toggleFuture.get(30, TimeUnit.SECONDS);
            for (Future<?> f : searchFutures) {
                f.get(30, TimeUnit.SECONDS);
            }
        } finally {
            pool.shutdownNow();
        }
        assertEquals(90, iterations.get());
    }
}
