package com.campuscore.backend.integration;

import com.campuscore.backend.BackendApplication;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.Notice;
import com.campuscore.backend.entity.Poll;
import com.campuscore.backend.entity.PollOption;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.NoticeAudience;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.repository.BatchRepository;
import com.campuscore.backend.repository.DegreeRepository;
import com.campuscore.backend.repository.FacultyRepository;
import com.campuscore.backend.repository.NoticeRepository;
import com.campuscore.backend.repository.PollOptionRepository;
import com.campuscore.backend.repository.PollRepository;
import com.campuscore.backend.repository.UserRepository;
import com.campuscore.backend.security.JwtService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceUtils;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;

import jakarta.persistence.EntityManager;
import javax.sql.DataSource;
import java.net.URI;
import java.security.SecureRandom;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Opt-in real PostgreSQL/Flyway tests for polls. Nothing is mocked. A fresh schema is created
 * and kept for inspection; test data rolls back after each test.
 */
@EnabledIfEnvironmentVariable(named = "NOTICEBOARD_POSTGRES_TESTS", matches = "true")
@SpringBootTest(classes = BackendApplication.class, webEnvironment = SpringBootTest.WebEnvironment.MOCK,
        properties = {"spring.jpa.hibernate.ddl-auto=validate", "spring.flyway.clean-disabled=true",
                "spring.flyway.validate-on-migrate=true", "spring.flyway.baseline-on-migrate=false",
                "spring.flyway.create-schemas=false"})
@AutoConfigureMockMvc
@Transactional
class PollPostgresIntegrationTest {

    private static final String SCHEMA = "pollboard_test_" + UUID.randomUUID().toString().replace("-", "");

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
        System.out.println("Poll PostgreSQL review schema retained: " + SCHEMA);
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

    @Autowired private NoticeRepository notices;
    @Autowired private UserRepository users;
    @Autowired private FacultyRepository faculties;
    @Autowired private BatchRepository batchRepository;
    @Autowired private PollRepository polls;
    @Autowired private PollOptionRepository pollOptions;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private MockMvc mvc;
    @Autowired private JwtService jwt;
    @Autowired private ObjectMapper json;
    @Autowired private DataSource dataSource;
    @Autowired private EntityManager em;
    @Autowired private DegreeRepository degreeRepository;

    private record PollFixture(Poll poll, PollOption yes, PollOption no) { }

    private Faculty facultyA;
    private Faculty facultyB;
    private UUID aiB24;
    private UUID itB24;
    private UUID aiB25;
    private UUID legacyBatch;
    private UUID otherFacultyB24;
    private User author;
    private PollFixture cohort;   // BATCH notice for B24 of faculty A
    private PollFixture aiOnly;   // DEGREE_BATCH notice for AI-B24 only

    @BeforeEach
    void seed() {
        facultyA = faculties.saveAndFlush(new Faculty(null, "Faculty A " + UUID.randomUUID()));
        facultyB = faculties.saveAndFlush(new Faculty(null, "Faculty B " + UUID.randomUUID()));
        UUID degreeAi = insertDegree(facultyA, "AI");
        UUID degreeIt = insertDegree(facultyA, "IT");
        UUID degreeOther = insertDegree(facultyB, "AI");
        aiB24 = insertBatchRow(degreeAi, "AI-B24", "B24");
        itB24 = insertBatchRow(degreeIt, "IT-B24", "B24");
        aiB25 = insertBatchRow(degreeAi, "AI-B25", "B25");
        legacyBatch = insertBatchRow(degreeAi, "Legacy", null);
        otherFacultyB24 = insertBatchRow(degreeOther, "Other-B24", "B24");
        author = account(Role.MAIN_REP, facultyA, aiB24);

        UUID cohortNotice = insertNotice(NoticeAudience.BATCH, null, null, "B24");
        UUID aiNotice = insertNotice(NoticeAudience.DEGREE_BATCH, degreeAi, aiB24, null);
        cohort = newPoll(cohortNotice);
        aiOnly = newPoll(aiNotice);
    }

    // ---------- schema ----------

    @Test
    void v7InstalledThePollConstraintsThatProtectVotes() {
        assertEquals(2, jdbc.queryForObject("""
                SELECT count(*) FROM pg_constraint
                WHERE conrelid = 'poll_votes'::regclass
                  AND conname IN ('uq_poll_vote_user', 'fk_poll_vote_option') AND convalidated
                """, Integer.class));
    }

    // ---------- who may vote ----------

    @ParameterizedTest
    @EnumSource(Role.class)
    void voteRoleMatrix(Role role) throws Exception {
        boolean inCohort = role == Role.STUDENT || role == Role.MAIN_REP || role == Role.SUB_REP;
        User actor = account(role, role == Role.SYSTEM_ADMIN ? null : facultyA, inCohort ? aiB24 : null);
        int expected = role == Role.SYSTEM_ADMIN ? 403 : role == Role.FACULTY_ADMIN ? 404 : 200;

        vote(actor, cohort.poll().getId(), cohort.yes().getId()).andExpect(status().is(expected));

        assertEquals(expected == 200 ? 1 : 0, voteCount(cohort.poll().getId()));
    }

    @Test
    void outsidersCannotVoteReadOrCloseAndNothingChanges() throws Exception {
        List<User> outsiders = List.of(
                account(Role.STUDENT, facultyA, aiB25),
                account(Role.STUDENT, facultyB, otherFacultyB24),
                account(Role.STUDENT, facultyA, null),
                account(Role.STUDENT, facultyA, legacyBatch),
                account(Role.STUDENT, null, aiB24));
        for (User outsider : outsiders) {
            vote(outsider, cohort.poll().getId(), cohort.yes().getId()).andExpect(status().isNotFound());
            results(outsider, cohort.poll().getId()).andExpect(status().isNotFound());
            close(outsider, cohort.poll().getId()).andExpect(status().isNotFound());
        }
        assertEquals(0, voteCount(cohort.poll().getId()));
        assertNull(cohort.poll().getClosedAt());
    }

    @Test
    void siblingDegreeSeesTheCohortPollButNotTheDegreeOnlyPoll() throws Exception {
        User itStudent = account(Role.STUDENT, facultyA, itB24);

        vote(itStudent, aiOnly.poll().getId(), aiOnly.yes().getId()).andExpect(status().isNotFound());
        vote(itStudent, cohort.poll().getId(), cohort.yes().getId()).andExpect(status().isOk());

        assertEquals(0, voteCount(aiOnly.poll().getId()));
        assertEquals(1, voteCount(cohort.poll().getId()));
    }

        // ---------- Main Rep sees every degree of the cohort; Sub Rep only their own ----------

    @Test
    void mainRepOfSiblingDegreeCanReadAndVoteButSubRepCannotAndOnlyTheAuthorCanClose() throws Exception {
        User itMainRep = account(Role.MAIN_REP, facultyA, itB24);
        User itSubRep = account(Role.SUB_REP, facultyA, itB24);
        UUID pollId = aiOnly.poll().getId();

        results(itSubRep, pollId).andExpect(status().isNotFound());
        results(itMainRep, pollId).andExpect(status().isOk());
        close(itMainRep, pollId).andExpect(status().isForbidden());
        assertNull(aiOnly.poll().getClosedAt());
        vote(itMainRep, pollId, aiOnly.yes().getId()).andExpect(status().isOk());
        assertEquals(1, voteCount(pollId));
    }

    @Test
    void mainRepOfAnotherCohortOrFacultyCannotTouchTheDegreeOnlyPoll() throws Exception {
        User otherCohort = account(Role.MAIN_REP, facultyA, aiB25);
        User otherFaculty = account(Role.MAIN_REP, facultyB, otherFacultyB24);
        UUID pollId = aiOnly.poll().getId();

        for (User rep : List.of(otherCohort, otherFaculty)) {
            results(rep, pollId).andExpect(status().isNotFound());
            vote(rep, pollId, aiOnly.yes().getId()).andExpect(status().isNotFound());
            close(rep, pollId).andExpect(status().isNotFound());
        }
        assertEquals(0, voteCount(pollId));
        assertNull(aiOnly.poll().getClosedAt());
    }

    @Test
    void mainRepFeedIncludesTheSiblingDegreeNoticeButSubRepFeedDoesNot() {
        UUID noticeId = aiOnly.poll().getNotice().getId();

        List<UUID> mainRepFeed = notices.findVisibleToBatchMember(facultyA.getId(), "B24", itB24, true)
                .stream().map(Notice::getId).toList();
        List<UUID> subRepFeed = notices.findVisibleToBatchMember(facultyA.getId(), "B24", itB24, false)
                .stream().map(Notice::getId).toList();

        assertTrue(mainRepFeed.contains(noticeId));
        assertTrue(!subRepFeed.contains(noticeId));
    }
    
    // ---------- foreign option and duplicate vote ----------

    @Test
    void optionOfAnotherPollIsRejectedByTheServiceAndByTheDatabase() throws Exception {
        User student = account(Role.STUDENT, facultyA, aiB24);

        vote(student, cohort.poll().getId(), aiOnly.yes().getId()).andExpect(status().isBadRequest());
        assertEquals(0, voteCount(cohort.poll().getId()));

        assertInsertRejected(cohort.poll().getId(), aiOnly.yes().getId(), student.getId(),
                "23503", "fk_poll_vote_option");
    }

    @Test
    void secondVoteIsAConflictAndTheDatabaseAlsoRefusesIt() throws Exception {
        User student = account(Role.STUDENT, facultyA, aiB24);

        vote(student, cohort.poll().getId(), cohort.yes().getId()).andExpect(status().isOk());
        vote(student, cohort.poll().getId(), cohort.no().getId()).andExpect(status().isConflict());
        assertEquals(1, voteCount(cohort.poll().getId()));

        assertInsertRejected(cohort.poll().getId(), cohort.no().getId(), student.getId(),
                "23505", "uq_poll_vote_user");
    }

    // ---------- closed and expired polls ----------

    @Test
    void closedPollRejectsVotesAndCannotBeClosedTwice() throws Exception {
        close(author, cohort.poll().getId()).andExpect(status().isOk()).andExpect(jsonPath("$.open").value(false));
        assertNotNull(cohort.poll().getClosedAt());

        User student = account(Role.STUDENT, facultyA, itB24);
        vote(student, cohort.poll().getId(), cohort.yes().getId()).andExpect(status().isConflict());
        close(author, cohort.poll().getId()).andExpect(status().isConflict());
        assertEquals(0, voteCount(cohort.poll().getId()));
    }

    @Test
    void pollPastItsDeadlineRejectsVotes() throws Exception {
        cohort.poll().setClosesAt(Instant.now().minus(1, ChronoUnit.MINUTES));
        polls.saveAndFlush(cohort.poll());

        User student = account(Role.STUDENT, facultyA, aiB24);
        vote(student, cohort.poll().getId(), cohort.yes().getId()).andExpect(status().isConflict());
        results(student, cohort.poll().getId()).andExpect(status().isOk()).andExpect(jsonPath("$.open").value(false));
        assertEquals(0, voteCount(cohort.poll().getId()));
    }

    // ---------- who may close ----------

    @Test
    void facultyAdminOfTheNoticeFacultyCanCloseABatchPoll() throws Exception {
        User facultyAdmin = account(Role.FACULTY_ADMIN, facultyA, null);

        close(facultyAdmin, cohort.poll().getId()).andExpect(status().isOk());

        assertNotNull(cohort.poll().getClosedAt());
    }

    @Test
    void otherFacultyAdminAndPlainStudentsCannotClose() throws Exception {
        User otherAdmin = account(Role.FACULTY_ADMIN, facultyB, null);
        User student = account(Role.STUDENT, facultyA, itB24);

        close(otherAdmin, cohort.poll().getId()).andExpect(status().isNotFound());
        close(student, cohort.poll().getId()).andExpect(status().isForbidden());

        assertNull(cohort.poll().getClosedAt());
    }

    // ---------- results ----------

    @Test
    void resultsShowCountsAndPercentagesButNeverWhoVoted() throws Exception {
        User first = account(Role.STUDENT, facultyA, aiB24);
        User second = account(Role.STUDENT, facultyA, itB24);
        vote(first, cohort.poll().getId(), cohort.yes().getId()).andExpect(status().isOk());
        vote(second, cohort.poll().getId(), cohort.no().getId()).andExpect(status().isOk());

        String body = results(first, cohort.poll().getId())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalVotes").value(2))
                .andExpect(jsonPath("$.options[0].percentage").value(50.0))
                .andExpect(jsonPath("$.myVoteOptionId").value(cohort.yes().getId().toString()))
                .andReturn().getResponse().getContentAsString();

        for (User voter : List.of(first, second)) {
            assertFalse(body.contains(voter.getId().toString()), "voter id must not appear in results");
            assertFalse(body.contains(voter.getEmail()), "voter email must not appear in results");
        }
        assertFalse(body.contains("\"userId\""));
    }

    @Test
    void resultsWithNoVotesAreZeroNotNaN() throws Exception {
        User student = account(Role.STUDENT, facultyA, aiB24);

        results(student, cohort.poll().getId())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalVotes").value(0))
                .andExpect(jsonPath("$.options[0].percentage").value(0.0))
                .andExpect(jsonPath("$.options[1].percentage").value(0.0));
    }

    // ---------- delete notices (reps only) ----------

    @Test
    void mainRepOfSiblingDegreeDeletesTheDegreeNoticeWithItsPollOptionsAndVotes() throws Exception {
        User itMainRep = account(Role.MAIN_REP, facultyA, itB24);
        User aiStudent = account(Role.STUDENT, facultyA, aiB24);
        UUID pollId = aiOnly.poll().getId();
        UUID noticeId = aiOnly.poll().getNotice().getId();
        vote(aiStudent, pollId, aiOnly.yes().getId()).andExpect(status().isOk());
        vote(itMainRep, pollId, aiOnly.no().getId()).andExpect(status().isOk());
        assertEquals(2, voteCount(pollId));

        deleteNotice(itMainRep, noticeId).andExpect(status().isNoContent());

        assertNoticeFullyGone(aiOnly);
        assertNoticeUntouched(cohort, 0);
        deleteNotice(itMainRep, noticeId).andExpect(status().isNotFound());
    }

    @Test
    void subRepDeletesADegreeNoticeOfTheirOwnDegreeEvenWhenAMainRepWroteIt() throws Exception {
        User aiSubRep = account(Role.SUB_REP, facultyA, aiB24);

        deleteNotice(aiSubRep, aiOnly.poll().getNotice().getId()).andExpect(status().isNoContent());

        assertNoticeFullyGone(aiOnly);
        assertNoticeUntouched(cohort, 0);
    }

    @Test
    void subRepCanDeleteAWholeBatchNoticeAndTheVotesOfEveryDegreeGoWithIt() throws Exception {
        User itSubRep = account(Role.SUB_REP, facultyA, itB24);
        User aiStudent = account(Role.STUDENT, facultyA, aiB24);
        User itStudent = account(Role.STUDENT, facultyA, itB24);
        UUID pollId = cohort.poll().getId();
        vote(aiStudent, pollId, cohort.yes().getId()).andExpect(status().isOk());
        vote(itStudent, pollId, cohort.no().getId()).andExpect(status().isOk());

        deleteNotice(itSubRep, cohort.poll().getNotice().getId()).andExpect(status().isNoContent());

        assertNoticeFullyGone(cohort);
        assertNoticeUntouched(aiOnly, 0);
    }

    @Test
    void subRepOfSiblingDegreeCannotSeeOrDeleteTheDegreeOnlyNotice() throws Exception {
        User itSubRep = account(Role.SUB_REP, facultyA, itB24);

        deleteNotice(itSubRep, aiOnly.poll().getNotice().getId()).andExpect(status().isNotFound());

        assertNoticeUntouched(aiOnly, 0);
    }

    @Test
    void repsOfAnotherCohortOrFacultyCannotDeleteAnything() throws Exception {
        User otherCohort = account(Role.MAIN_REP, facultyA, aiB25);
        User otherFaculty = account(Role.MAIN_REP, facultyB, otherFacultyB24);

        for (User rep : List.of(otherCohort, otherFaculty)) {
            deleteNotice(rep, cohort.poll().getNotice().getId()).andExpect(status().isNotFound());
            deleteNotice(rep, aiOnly.poll().getNotice().getId()).andExpect(status().isNotFound());
        }

        assertNoticeUntouched(cohort, 0);
        assertNoticeUntouched(aiOnly, 0);
    }

    @ParameterizedTest
    @EnumSource(value = Role.class, names = {"STUDENT", "FACULTY_ADMIN", "SYSTEM_ADMIN"})
    void nonRepsCannotDeleteNotices(Role role) throws Exception {
        User actor = account(role, role == Role.SYSTEM_ADMIN ? null : facultyA, role == Role.STUDENT ? aiB24 : null);

        deleteNotice(actor, cohort.poll().getNotice().getId()).andExpect(status().isForbidden());

        assertNoticeUntouched(cohort, 0);
    }

    @Test
    void repCanSeeButCannotDeleteAFacultyNotice() throws Exception {
        UUID facultyNotice = insertNotice(NoticeAudience.FACULTY, null, null, null);
        User rep = account(Role.MAIN_REP, facultyA, aiB24);

        deleteNotice(rep, facultyNotice).andExpect(status().isForbidden());

        assertEquals(1, rows("notices", "id", facultyNotice));
    }

    @Test
    void aNoticeWithoutAPollCanBeDeleted() throws Exception {
        UUID plain = insertNotice(NoticeAudience.BATCH, null, null, "B24");
        User rep = account(Role.SUB_REP, facultyA, aiB24);

        deleteNotice(rep, plain).andExpect(status().isNoContent());

        assertEquals(0, rows("notices", "id", plain));
    }

    @Test
    void authorDeletesTheirOwnBatchNoticeWithItsPoll() throws Exception {
        UUID pollId = cohort.poll().getId();
        User student = account(Role.STUDENT, facultyA, aiB24);
        vote(student, pollId, cohort.yes().getId()).andExpect(status().isOk());

        deleteNotice(author, cohort.poll().getNotice().getId()).andExpect(status().isNoContent());

        assertNoticeFullyGone(cohort);
        assertNoticeUntouched(aiOnly, 0);
    }

    @Test
    void peerRepWhoIsNotTheAuthorMayDeleteAnotherRepsNotice() throws Exception {
        User peer = account(Role.SUB_REP, facultyA, aiB24);
        UUID noticeId = cohort.poll().getNotice().getId();
        assertTrue(!peer.getId().equals(author.getId()), "the deleting rep must not be the author");
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM notices WHERE id = ? AND author_id = ?",
                Integer.class, noticeId, author.getId()));

        deleteNotice(peer, noticeId).andExpect(status().isNoContent());

        assertNoticeFullyGone(cohort);
    }

    // ---------- historical faculty isolation ----------

    /** An admin later moves the AI degree to faculty B. Notices already published stay stamped faculty A. */
    private void moveAiDegreeToFacultyB() {
        UUID degreeId = jdbc.queryForObject("SELECT degree_id FROM batches WHERE id = ?", UUID.class, aiB24);
        var degree = degreeRepository.findById(degreeId).orElseThrow();
        degree.setFaculty(faculties.findById(facultyB.getId()).orElseThrow());
        degreeRepository.saveAndFlush(degree);
    }

    @Test
    void degreeNoticeStaysInItsStoredFacultyAfterTheDegreeMoves() throws Exception {
        moveAiDegreeToFacultyB();
        UUID noticeId = aiOnly.poll().getNotice().getId();
        UUID pollId = aiOnly.poll().getId();

        for (Role role : List.of(Role.STUDENT, Role.SUB_REP, Role.MAIN_REP)) {
            User moved = account(role, facultyB, aiB24);
            vote(moved, pollId, aiOnly.yes().getId()).andExpect(status().isNotFound());
            results(moved, pollId).andExpect(status().isNotFound());
            close(moved, pollId).andExpect(status().isNotFound());
            if (role != Role.STUDENT) {
                deleteNotice(moved, noticeId).andExpect(status().isNotFound());
            }
        }
        for (boolean mainRep : new boolean[]{false, true}) {
            List<UUID> feed = notices.findVisibleToBatchMember(facultyB.getId(), "B24", aiB24, mainRep)
                    .stream().map(Notice::getId).toList();
            assertFalse(feed.contains(noticeId), "feed leaked a notice stamped with another faculty");
        }
        assertNoticeUntouched(aiOnly, 0);
    }

    @Test
    void facultyAdminOfTheStoredFacultyKeepsOversightAfterTheDegreeMoves() throws Exception {
        moveAiDegreeToFacultyB();
        User facultyAdminA = account(Role.FACULTY_ADMIN, facultyA, null);

        close(facultyAdminA, aiOnly.poll().getId()).andExpect(status().isOk());

        assertEquals(1, rows("polls", "id", aiOnly.poll().getId()));
    }

    // ---------- helpers ----------

    private ResultActions deleteNotice(User actor, UUID noticeId) throws Exception {
        return mvc.perform(delete("/api/v1/notices/" + noticeId).header("Authorization", bearer(actor)));
    }

    private int rows(String table, String column, UUID id) {
        return jdbc.queryForObject("SELECT count(*) FROM " + table + " WHERE " + column + " = ?", Integer.class, id);
    }

    private void assertNoticeFullyGone(PollFixture fixture) {
        UUID noticeId = fixture.poll().getNotice().getId();
        UUID pollId = fixture.poll().getId();
        assertEquals(0, rows("notices", "id", noticeId));
        assertEquals(0, rows("polls", "id", pollId));
        assertEquals(0, rows("poll_options", "poll_id", pollId));
        assertEquals(0, rows("poll_votes", "poll_id", pollId));
    }

    private void assertNoticeUntouched(PollFixture fixture, int expectedVotes) {
        UUID noticeId = fixture.poll().getNotice().getId();
        UUID pollId = fixture.poll().getId();
        assertEquals(1, rows("notices", "id", noticeId));
        assertEquals(1, rows("polls", "id", pollId));
        assertEquals(2, rows("poll_options", "poll_id", pollId));
        assertEquals(expectedVotes, voteCount(pollId));
    }

    private ResultActions vote(User actor, UUID pollId, UUID optionId) throws Exception {
        return mvc.perform(post("/api/v1/polls/" + pollId + "/votes").header("Authorization", bearer(actor))
                .contentType(MediaType.APPLICATION_JSON).content("{\"optionId\":\"" + optionId + "\"}"));
    }

    private ResultActions results(User actor, UUID pollId) throws Exception {
        return mvc.perform(get("/api/v1/polls/" + pollId + "/results").header("Authorization", bearer(actor)));
    }

    private ResultActions close(User actor, UUID pollId) throws Exception {
        return mvc.perform(patch("/api/v1/polls/" + pollId + "/close").header("Authorization", bearer(actor)));
    }

    private int voteCount(UUID pollId) {
        return jdbc.queryForObject("SELECT count(*) FROM poll_votes WHERE poll_id = ?", Integer.class, pollId);
    }

    private void assertInsertRejected(UUID pollId, UUID optionId, UUID userId, String sqlState, String constraint)
            throws SQLException {
        // A savepoint lets this test's transaction recover after PostgreSQL rejects the row.
        var connection = DataSourceUtils.getConnection(dataSource);
        var savepoint = connection.setSavepoint();
        try (var statement = connection.prepareStatement("""
                INSERT INTO poll_votes (id, poll_id, option_id, user_id, created_at) VALUES (?, ?, ?, ?, ?)
                """)) {
            statement.setObject(1, UUID.randomUUID());
            statement.setObject(2, pollId);
            statement.setObject(3, optionId);
            statement.setObject(4, userId);
            statement.setTimestamp(5, Timestamp.from(Instant.now()));
            SQLException failure = assertThrows(SQLException.class, statement::executeUpdate);
            assertEquals(sqlState, failure.getSQLState());
            assertTrue(failure.getMessage().contains(constraint), failure.getMessage());
        } finally {
            connection.rollback(savepoint);
            connection.releaseSavepoint(savepoint);
            DataSourceUtils.releaseConnection(connection, dataSource);
        }
    }

    private PollFixture newPoll(UUID noticeId) {
        Notice notice = notices.findById(noticeId).orElseThrow();
        Poll poll = polls.saveAndFlush(new Poll(notice, "Question?", Instant.now().plus(1, ChronoUnit.DAYS)));
        PollOption yes = pollOptions.saveAndFlush(new PollOption(poll, "Yes", (short) 0));
        PollOption no = pollOptions.saveAndFlush(new PollOption(poll, "No", (short) 1));
        return new PollFixture(poll, yes, no);
    }

    private UUID insertDegree(Faculty faculty, String name) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO degrees (id, name, faculty_id) VALUES (?, ?, ?)",
                id, name + " " + id, faculty.getId());
        return id;
    }

    private UUID insertBatchRow(UUID degreeId, String name, String batchNumber) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO batches (id, name, year, degree_id, batch_number) VALUES (?, ?, '2024', ?, ?)",
                id, name, degreeId, batchNumber);
        return id;
    }

    private UUID insertNotice(NoticeAudience audience, UUID degreeId, UUID batchId, String batchNumber) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO notices (id, title, content, category, audience, author_id, faculty_id,
                                     degree_id, batch_id, batch_number, created_at)
                VALUES (?, ?, 'Details', 'ACADEMIC', ?, ?, ?, ?, ?, ?, ?)
                """, id, "Poll notice " + id, audience.name(), author.getId(), facultyA.getId(),
                degreeId, batchId, batchNumber, Timestamp.from(Instant.now()));
        return id;
    }

    private User account(Role role, Faculty faculty, UUID batchId) {
        User user = new User();
        user.setEmail(UUID.randomUUID() + "@noticeboard.test");
        user.setFirstName("Postgres");
        user.setLastName(role.name());
        user.setRole(role);
        user.setFaculty(faculty);
        if (batchId != null) {
            user.setBatch(batchRepository.findById(batchId).orElseThrow());
        }
        user.setActivated(true);
        return users.saveAndFlush(user);
    }

    private String bearer(User actor) { return "Bearer " + jwt.generateToken(actor); }
}