package com.campuscore.backend.integration;

import com.campuscore.backend.BackendApplication;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.repository.BatchRepository;
import com.campuscore.backend.repository.FacultyRepository;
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

import java.net.URI;
import java.security.SecureRandom;
import java.sql.DriverManager;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * Opt-in real PostgreSQL tests that need COMMITTED data and real threads, so this class is NOT
 * @Transactional. It deletes exactly the rows it created (children first) after every test.
 */
@EnabledIfEnvironmentVariable(named = "NOTICEBOARD_POSTGRES_TESTS", matches = "true")
@SpringBootTest(classes = BackendApplication.class, webEnvironment = SpringBootTest.WebEnvironment.MOCK,
        properties = {"spring.jpa.hibernate.ddl-auto=validate", "spring.flyway.clean-disabled=true",
                "spring.flyway.validate-on-migrate=true", "spring.flyway.baseline-on-migrate=false",
                "spring.flyway.create-schemas=false"})
@AutoConfigureMockMvc
class PollConcurrencyPostgresIntegrationTest {

    private static final String SCHEMA = "pollrace_test_" + UUID.randomUUID().toString().replace("-", "");
    private static final int THREADS = 6;

    @DynamicPropertySource
    static void isolatedDatabase(DynamicPropertyRegistry properties) throws Exception {
        String url = requireSetting("NOTICEBOARD_TEST_DB_URL");
        String username = requireSetting("NOTICEBOARD_TEST_DB_USERNAME");
        String password = System.getenv("NOTICEBOARD_TEST_DB_PASSWORD");
        if (password == null) {
            throw new IllegalStateException("Set NOTICEBOARD_TEST_DB_PASSWORD explicitly; no password is guessed.");
        }
        requireLocalTestDatabase(url);
        try (var connection = DriverManager.getConnection(url, username, password);
             var statement = connection.createStatement()) {
            statement.execute("CREATE SCHEMA " + SCHEMA);
        }
        System.out.println("Poll concurrency PostgreSQL schema retained: " + SCHEMA);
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

    static void requireLocalTestDatabase(String url) {
        if (!url.startsWith("jdbc:postgresql://")) {
            throw new IllegalArgumentException("NOTICEBOARD_TEST_DB_URL must be a local PostgreSQL JDBC URL.");
        }
        URI target = URI.create(url.substring("jdbc:".length()));
        if (target.getHost() == null || !List.of("localhost", "127.0.0.1", "[::1]").contains(target.getHost())
                || target.getUserInfo() != null || target.getQuery() != null || target.getFragment() != null
                || target.getPath() == null || !target.getPath().matches("/[a-z][a-z0-9_]*_test")) {
            throw new IllegalArgumentException(
                    "Use an explicit loopback database whose name ends in _test, without URL credentials or parameters.");
        }
    }

    private static String requireSetting(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) {
            throw new IllegalStateException("Set " + name + " explicitly before enabling PostgreSQL tests.");
        }
        return value;
    }

    @Autowired private UserRepository users;
    @Autowired private FacultyRepository faculties;
    @Autowired private BatchRepository batchRepository;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private MockMvc mvc;
    @Autowired private JwtService jwt;
    @Autowired private ObjectMapper json;

    private final List<UUID> userIds = new ArrayList<>();
    private final List<UUID> batchIds = new ArrayList<>();
    private final List<UUID> degreeIds = new ArrayList<>();
    private final List<UUID> facultyIds = new ArrayList<>();

    private Faculty faculty;
    private UUID batchId;
    private User rep;

    @BeforeEach
    void seed() {
        faculty = faculties.saveAndFlush(new Faculty(null, "Race Faculty " + UUID.randomUUID()));
        facultyIds.add(faculty.getId());
        UUID degreeId = UUID.randomUUID();
        jdbc.update("INSERT INTO degrees (id, name, faculty_id) VALUES (?, ?, ?)",
                degreeId, "Race Degree " + degreeId, faculty.getId());
        degreeIds.add(degreeId);
        batchId = UUID.randomUUID();
        jdbc.update("INSERT INTO batches (id, name, year, degree_id, batch_number) VALUES (?, 'Race-B24', '2024', ?, 'B24')",
                batchId, degreeId);
        batchIds.add(batchId);
        rep = account(Role.MAIN_REP);
    }

    @AfterEach
    void cleanUpOnlyWhatThisTestCreated() {
        // children first: every foreign key here is ON DELETE RESTRICT
        for (UUID u : userIds) {
            jdbc.update("DELETE FROM poll_votes WHERE user_id = ?", u);
        }
        for (UUID u : userIds) {
            jdbc.update("DELETE FROM poll_options WHERE poll_id IN (SELECT id FROM polls WHERE notice_id IN "
                    + "(SELECT id FROM notices WHERE author_id = ?))", u);
            jdbc.update("DELETE FROM polls WHERE notice_id IN (SELECT id FROM notices WHERE author_id = ?)", u);
            jdbc.update("DELETE FROM notices WHERE author_id = ?", u);
        }
        for (UUID u : userIds) jdbc.update("DELETE FROM users WHERE id = ?", u);
        for (UUID b : batchIds) jdbc.update("DELETE FROM batches WHERE id = ?", b);
        for (UUID d : degreeIds) jdbc.update("DELETE FROM degrees WHERE id = ?", d);
        for (UUID f : facultyIds) jdbc.update("DELETE FROM faculties WHERE id = ?", f);
    }

    @Test
    void exactlyOneVoteSurvivesWhenTheSameStudentVotesManyTimesAtOnce() throws Exception {
        Published poll = publishPoll("Race A " + UUID.randomUUID(), List.of("Yes", "No"));
        User student = account(Role.STUDENT);

        List<Callable<Integer>> tasks = new ArrayList<>();
        for (int i = 0; i < THREADS; i++) {
            tasks.add(() -> voteStatus(student, poll.pollId(), poll.optionIds().get(0)));
        }
        List<Integer> statuses = runTogether(tasks);

        assertEquals(1, Collections.frequency(statuses, 200), "statuses: " + statuses);
        assertEquals(THREADS - 1, Collections.frequency(statuses, 409), "statuses: " + statuses);
        assertEquals(1, voteCount(poll.pollId()));
    }

    @Test
    void differentStudentsVotingAtOnceAreAllCountedExactlyOnce() throws Exception {
        Published poll = publishPoll("Race B " + UUID.randomUUID(), List.of("Yes", "No"));
        List<User> students = new ArrayList<>();
        for (int i = 0; i < THREADS; i++) students.add(account(Role.STUDENT));

        List<Callable<Integer>> tasks = new ArrayList<>();
        for (int i = 0; i < THREADS; i++) {
            User s = students.get(i);
            UUID option = poll.optionIds().get(i % 2);
            tasks.add(() -> voteStatus(s, poll.pollId(), option));
        }
        List<Integer> statuses = runTogether(tasks);

        assertEquals(THREADS, Collections.frequency(statuses, 200), "statuses: " + statuses);
        assertEquals(THREADS, voteCount(poll.pollId()));
        JsonNode results = json.readTree(mvc.perform(get("/api/v1/polls/" + poll.pollId() + "/results")
                        .header("Authorization", bearer(rep))).andReturn().getResponse().getContentAsString());
        assertEquals(THREADS, results.get("totalVotes").asInt());
        assertEquals(50.0, results.get("options").get(0).get("percentage").asDouble(), 0.001);
    }

    @Test
    void invalidPollLeavesNoNoticeBehindAndValidPollIsStoredTogether() throws Exception {
        String badTitle = "Bad poll " + UUID.randomUUID();
        int badStatus = publishRaw(badTitle, List.of("Only one")).andReturnStatus();
        assertEquals(400, badStatus);
        assertEquals(0, noticeCount(badTitle), "a rejected poll must not leave its notice behind");

        String pastTitle = "Past deadline " + UUID.randomUUID();
        assertEquals(400, publishRaw(pastTitle, List.of("A", "B"), Instant.now().minus(1, ChronoUnit.HOURS))
                .andReturnStatus());
        assertEquals(0, noticeCount(pastTitle));

        String goodTitle = "Good poll " + UUID.randomUUID();
        assertEquals(201, publishRaw(goodTitle, List.of("A", "B")).andReturnStatus());
        assertEquals(1, noticeCount(goodTitle));
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM polls p JOIN notices n ON n.id = p.notice_id "
                + "WHERE n.title = ?", Integer.class, goodTitle));
        assertEquals(2, jdbc.queryForObject("SELECT count(*) FROM poll_options o JOIN polls p ON p.id = o.poll_id "
                + "JOIN notices n ON n.id = p.notice_id WHERE n.title = ?", Integer.class, goodTitle));
    }
    @Test
    void closeTotalAlwaysEqualsVotesInDatabaseWhenVotesRaceWithClose() throws Exception {
        for (int round = 0; round < 20; round++) {
            Published poll = publishPoll("Race close " + UUID.randomUUID(), List.of("Yes", "No"));
            List<User> students = new ArrayList<>();
            for (int i = 0; i < THREADS; i++) students.add(account(Role.STUDENT));

            AtomicInteger closeTotal = new AtomicInteger(-1);
            List<Callable<Integer>> tasks = new ArrayList<>();
            tasks.add(() -> {
                var response = mvc.perform(patch("/api/v1/polls/" + poll.pollId() + "/close")
                                .header("Authorization", bearer(rep)))
                        .andReturn().getResponse();
                if (response.getStatus() == 200) {
                    closeTotal.set(json.readTree(response.getContentAsString()).get("totalVotes").asInt());
                }
                return response.getStatus();
            });
            for (int i = 0; i < THREADS; i++) {
                User s = students.get(i);
                UUID option = poll.optionIds().get(i % 2);
                tasks.add(() -> voteStatus(s, poll.pollId(), option));
            }
            List<Integer> statuses = runTogether(tasks);

            assertEquals(200, statuses.get(0), "close failed in round " + round + ": " + statuses);
            for (int i = 1; i < statuses.size(); i++) {
                assertTrue(statuses.get(i) == 200 || statuses.get(i) == 409,
                        "unexpected vote status in round " + round + ": " + statuses);
            }
            assertEquals(closeTotal.get(), voteCount(poll.pollId()),
                    "a vote was saved after close returned its total, round " + round + ": " + statuses);
        }
    }
    @Test
    void deleteRacingWithVotesLeavesNothingHalfDeletedAndEveryVoteIsCountedOrRefused() throws Exception {
        for (int round = 0; round < 20; round++) {
            Published poll = publishPoll("Race delete " + UUID.randomUUID(), List.of("Yes", "No"));
            UUID noticeId = jdbc.queryForObject("SELECT notice_id FROM polls WHERE id = ?", UUID.class, poll.pollId());
            List<User> students = new ArrayList<>();
            for (int i = 0; i < THREADS; i++) students.add(account(Role.STUDENT));

            List<Callable<Integer>> tasks = new ArrayList<>();
            tasks.add(() -> mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                            .delete("/api/v1/notices/" + noticeId).header("Authorization", bearer(rep)))
                    .andReturn().getResponse().getStatus());
            for (int i = 0; i < THREADS; i++) {
                User s = students.get(i);
                UUID option = poll.optionIds().get(i % 2);
                tasks.add(() -> voteStatus(s, poll.pollId(), option));
            }
            List<Integer> statuses = runTogether(tasks);

            String where = " in round " + round + ": " + statuses;
            assertEquals(204, statuses.get(0), "delete failed" + where);
            for (int i = 1; i < statuses.size(); i++) {
                assertTrue(statuses.get(i) == 200 || statuses.get(i) == 404, "unexpected vote status" + where);
            }
            assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM notices WHERE id = ?", Integer.class, noticeId),
                    "notice left behind" + where);
            assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM polls WHERE id = ?", Integer.class, poll.pollId()),
                    "poll left behind" + where);
            assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM poll_options WHERE poll_id = ?", Integer.class, poll.pollId()),
                    "options left behind" + where);
            assertEquals(0, voteCount(poll.pollId()), "votes left behind" + where);
        }
    }

    // ---------- helpers ----------

    private record Published(UUID pollId, List<UUID> optionIds) { }

    private record Outcome(int status, String body) {
        int andReturnStatus() { return status; }
    }

    private Published publishPoll(String title, List<String> options) throws Exception {
        Outcome outcome = publishRaw(title, options);
        assertEquals(201, outcome.status(), outcome.body());
        UUID pollId = UUID.fromString(json.readTree(outcome.body()).get("poll").get("pollId").asText());
        JsonNode results = json.readTree(mvc.perform(get("/api/v1/polls/" + pollId + "/results")
                .header("Authorization", bearer(rep))).andReturn().getResponse().getContentAsString());
        List<UUID> optionIds = new ArrayList<>();
        for (JsonNode o : results.get("options")) optionIds.add(UUID.fromString(o.get("id").asText()));
        return new Published(pollId, optionIds);
    }

    private Outcome publishRaw(String title, List<String> options) throws Exception {
        return publishRaw(title, options, Instant.now().plus(1, ChronoUnit.DAYS));
    }

    private Outcome publishRaw(String title, List<String> options, Instant closesAt) throws Exception {
        Map<String, Object> poll = new HashMap<>();
        poll.put("question", "Question?");
        poll.put("closesAt", closesAt.toString());
        poll.put("options", options);
        Map<String, Object> body = new HashMap<>();
        body.put("title", title);
        body.put("content", "Details");
        body.put("category", "ACADEMIC");
        body.put("audience", "BATCH");
        body.put("poll", poll);
        var response = mvc.perform(post("/api/v1/notices").header("Authorization", bearer(rep))
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body)))
                .andReturn().getResponse();
        return new Outcome(response.getStatus(), response.getContentAsString());
    }

    private int voteStatus(User actor, UUID pollId, UUID optionId) throws Exception {
        return mvc.perform(post("/api/v1/polls/" + pollId + "/votes").header("Authorization", bearer(actor))
                .contentType(MediaType.APPLICATION_JSON).content("{\"optionId\":\"" + optionId + "\"}"))
                .andReturn().getResponse().getStatus();
    }

    private List<Integer> runTogether(List<Callable<Integer>> tasks) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(tasks.size());
        try {
            CountDownLatch ready = new CountDownLatch(tasks.size());
            CountDownLatch go = new CountDownLatch(1);
            List<Future<Integer>> futures = new ArrayList<>();
            for (Callable<Integer> task : tasks) {
                futures.add(pool.submit(() -> {
                    ready.countDown();
                    go.await();
                    return task.call();
                }));
            }
            assertTrue(ready.await(30, TimeUnit.SECONDS), "threads did not all start");
            go.countDown();
            List<Integer> statuses = new ArrayList<>();
            for (Future<Integer> f : futures) statuses.add(f.get(60, TimeUnit.SECONDS));
            return statuses;
        } finally {
            pool.shutdownNow();
        }
    }

    private int voteCount(UUID pollId) {
        return jdbc.queryForObject("SELECT count(*) FROM poll_votes WHERE poll_id = ?", Integer.class, pollId);
    }

    private int noticeCount(String title) {
        return jdbc.queryForObject("SELECT count(*) FROM notices WHERE title = ?", Integer.class, title);
    }

    private User account(Role role) {
        User user = new User();
        user.setEmail(UUID.randomUUID() + "@noticeboard.test");
        user.setFirstName("Race");
        user.setLastName(role.name());
        user.setRole(role);
        user.setFaculty(faculty);
        user.setBatch(batchRepository.findById(batchId).orElseThrow());
        user.setActivated(true);
        User saved = users.saveAndFlush(user);
        userIds.add(saved.getId());
        return saved;
    }

    private String bearer(User actor) { return "Bearer " + jwt.generateToken(actor); }
}