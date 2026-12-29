package com.campuscore.backend.integration;

import com.campuscore.backend.BackendApplication;
import com.campuscore.backend.dto.NoticeResponseDto;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.Notice;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.NoticeAudience;
import com.campuscore.backend.enums.NoticeCategory;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.repository.FacultyRepository;
import com.campuscore.backend.repository.NoticeRepository;
import com.campuscore.backend.repository.UserRepository;
import com.campuscore.backend.security.JwtService;
import com.campuscore.backend.service.NoticeService;
import com.campuscore.backend.repository.BatchRepository;
import com.fasterxml.jackson.databind.JsonNode;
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
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.jdbc.datasource.DataSourceUtils;

import javax.sql.DataSource;

import java.net.URI;
import java.security.SecureRandom;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Opt-in real PostgreSQL/Flyway tests. No storage, service, or security beans are mocked.
 * A new schema is retained for inspection; test fixture changes roll back after each test.
 */
@EnabledIfEnvironmentVariable(named = "NOTICEBOARD_POSTGRES_TESTS", matches = "true")
@SpringBootTest(classes = BackendApplication.class, webEnvironment = SpringBootTest.WebEnvironment.MOCK,
        properties = {"spring.jpa.hibernate.ddl-auto=validate", "spring.flyway.clean-disabled=true",
                "spring.flyway.validate-on-migrate=true", "spring.flyway.baseline-on-migrate=false",
                "spring.flyway.create-schemas=false"})
@AutoConfigureMockMvc
@Transactional
class NoticePostgresIntegrationTest {

    private static final String SCHEMA = "noticeboard_test_" + UUID.randomUUID().toString().replace("-", "");

    @DynamicPropertySource
    static void isolatedDatabase(DynamicPropertyRegistry properties) throws Exception {
        String url = requireSetting("NOTICEBOARD_TEST_DB_URL");
        String username = requireSetting("NOTICEBOARD_TEST_DB_USERNAME");
        String password = System.getenv("NOTICEBOARD_TEST_DB_PASSWORD");
        if (password == null) {
            throw new IllegalStateException("Set NOTICEBOARD_TEST_DB_PASSWORD explicitly; no password is guessed.");
        }
        requireLocalTestDatabase(url);
        // CREATE (not IF NOT EXISTS) fails closed if the randomly named schema somehow already exists.
        try (var connection = DriverManager.getConnection(url, username, password);
             var statement = connection.createStatement()) {
            statement.execute("CREATE SCHEMA " + SCHEMA);
        }
        System.out.println("Noticeboard PostgreSQL review schema retained: " + SCHEMA);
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
    @Autowired private NoticeService service;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private MockMvc mvc;
    @Autowired private JwtService jwt;
    @Autowired private ObjectMapper json;
    @Autowired private DataSource dataSource;

    private Faculty facultyA;
    private Faculty facultyB;
    private User admin;
    private UUID generalAcademic;
    private UUID generalLife;
    private UUID facultyAAcademic;
    private UUID facultyALife;
    private UUID facultyBAcademic;
    private UUID facultyBLife;

    @BeforeEach
    void seedNoticesInDeliberatelyUnsortedInsertionOrder() {
        facultyA = faculties.saveAndFlush(new Faculty(null, "Faculty A " + UUID.randomUUID()));
        facultyB = faculties.saveAndFlush(new Faculty(null, "Faculty B " + UUID.randomUUID()));
        admin = account(Role.SYSTEM_ADMIN, null);
        generalAcademic = insertNotice(NoticeCategory.ACADEMIC, null, 1);
        facultyBAcademic = insertNotice(NoticeCategory.ACADEMIC, facultyB, 5);
        facultyALife = insertNotice(NoticeCategory.CAMPUS_LIFE, facultyA, 4);
        generalLife = insertNotice(NoticeCategory.CAMPUS_LIFE, null, 2);
        facultyBLife = insertNotice(NoticeCategory.CAMPUS_LIFE, facultyB, 6);
        facultyAAcademic = insertNotice(NoticeCategory.ACADEMIC, facultyA, 3);
    }

    @Test
    void flywayAppliedThroughV11AndInstalledValidatedAudienceShapeConstraint() {
        assertEquals(SCHEMA, jdbc.queryForObject("SELECT current_schema()", String.class));
        assertEquals(List.of("1", "2", "3", "4", "5", "6", "6.5", "7", "8", "9", "10", "11"), jdbc.queryForList(
                "SELECT CASE WHEN success THEN version ELSE 'FAILED' END FROM flyway_schema_history WHERE version IS NOT NULL OR NOT success ORDER BY installed_rank",
                String.class));
        assertEquals(0, jdbc.queryForObject(
                "SELECT count(*) FROM flyway_schema_history WHERE NOT success", Integer.class));
        assertEquals(1, jdbc.queryForObject("""
                SELECT count(*) FROM pg_constraint
                WHERE conrelid = 'notices'::regclass AND conname = 'ck_notice_audience_shape' AND convalidated
                """, Integer.class));
    }

    @Test
    void databaseRejectsGeneralNoticeWithFaculty() throws SQLException {
        assertConstraintRejects("GENERAL", facultyA.getId());
    }

    @Test
    void databaseRejectsFacultyNoticeWithoutFaculty() throws SQLException {
        assertConstraintRejects("FACULTY", null);
    }

    @Test
    void repositoryReturnsOnlyGeneralAndFacultyAInNewestFirstOrder() {
        assertEquals(List.of(facultyALife, facultyAAcademic, generalLife, generalAcademic), ids(
                notices.findByFacultyIsNullOrFaculty_IdOrderByCreatedAtDesc(facultyA.getId())));
    }

    @Test
    void repositoryReturnsOnlyGeneralAndFacultyBInNewestFirstOrder() {
        assertEquals(List.of(facultyBLife, facultyBAcademic, generalLife, generalAcademic), ids(
                notices.findByFacultyIsNullOrFaculty_IdOrderByCreatedAtDesc(facultyB.getId())));
    }

    @Test
    void repositoryWithNullFacultyReturnsOnlyGeneral() {
        assertEquals(List.of(generalLife, generalAcademic), ids(
                notices.findByFacultyIsNullOrFaculty_IdOrderByCreatedAtDesc(null)));
    }

    @ParameterizedTest
    @EnumSource(NoticeCategory.class)
    void repositoryCategoryFilteringPreservesFacultyIsolation(NoticeCategory category) {
        List<UUID> expectedA = category == NoticeCategory.ACADEMIC
                ? List.of(facultyAAcademic, generalAcademic) : List.of(facultyALife, generalLife);
        List<UUID> expectedB = category == NoticeCategory.ACADEMIC
                ? List.of(facultyBAcademic, generalAcademic) : List.of(facultyBLife, generalLife);
        assertEquals(expectedA, ids(notices
                .findByCategoryAndFacultyIsNullOrCategoryAndFaculty_IdOrderByCreatedAtDesc(
                        category, category, facultyA.getId())));
        assertEquals(expectedB, ids(notices
                .findByCategoryAndFacultyIsNullOrCategoryAndFaculty_IdOrderByCreatedAtDesc(
                        category, category, facultyB.getId())));
        assertEquals(category == NoticeCategory.ACADEMIC ? List.of(generalAcademic) : List.of(generalLife),
                ids(notices.findByCategoryAndFacultyIsNullOrCategoryAndFaculty_IdOrderByCreatedAtDesc(
                        category, category, null)));
    }

    @Test
    void systemAdminRepositoryQueriesIncludeBothFacultiesAndBothCategoriesInOrder() {
        assertEquals(List.of(facultyBLife, facultyBAcademic, facultyALife, facultyAAcademic, generalLife, generalAcademic),
                ids(notices.findAllByOrderByCreatedAtDesc()));
        assertEquals(List.of(facultyBAcademic, facultyAAcademic, generalAcademic),
                ids(notices.findByCategoryOrderByCreatedAtDesc(NoticeCategory.ACADEMIC)));
        assertEquals(List.of(facultyBLife, facultyALife, generalLife),
                ids(notices.findByCategoryOrderByCreatedAtDesc(NoticeCategory.CAMPUS_LIFE)));
    }

    @ParameterizedTest
    @EnumSource(Role.class)
    void realEndpointsEnforcePublicationForEveryRole(Role role) throws Exception {
        User actor = account(role, facultyA);
        long before = notices.count();
        for (var request : List.of(body("GENERAL", null), body("FACULTY", facultyA.getId()),
                body("FACULTY", facultyB.getId()))) {
            boolean allowed = role == Role.SYSTEM_ADMIN || (role == Role.FACULTY_ADMIN
                    && facultyA.getId().equals(request.get("facultyId")));
            mvc.perform(post("/api/v1/notices").header("Authorization", bearer(actor))
                            .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(request)))
                    .andExpect(status().is(allowed ? 201 : 403));
        }
        assertEquals(before + (role == Role.SYSTEM_ADMIN ? 3 : role == Role.FACULTY_ADMIN ? 1 : 0), notices.count());
    }

    @ParameterizedTest
    @EnumSource(Role.class)
    void realEndpointsEnforceReadingAndCategoryFilteringForEveryRole(Role role) throws Exception {
        User actor = account(role, facultyA);
        List<UUID> expected = role == Role.SYSTEM_ADMIN
                ? List.of(facultyBLife, facultyBAcademic, facultyALife, facultyAAcademic, generalLife, generalAcademic)
                : List.of(facultyALife, facultyAAcademic, generalLife, generalAcademic);
        assertEquals(expected, readIds(actor, null));
        assertEquals(role == Role.SYSTEM_ADMIN ? List.of(facultyBAcademic, facultyAAcademic, generalAcademic)
                : List.of(facultyAAcademic, generalAcademic), readIds(actor, NoticeCategory.ACADEMIC));
        assertEquals(role == Role.SYSTEM_ADMIN ? List.of(facultyBLife, facultyALife, generalLife)
                : List.of(facultyALife, generalLife), readIds(actor, NoticeCategory.CAMPUS_LIFE));
        if (role != Role.SYSTEM_ADMIN) {
            actor.setFaculty(facultyB);
            users.saveAndFlush(actor);
            assertEquals(List.of(facultyBLife, facultyBAcademic, generalLife, generalAcademic), readIds(actor, null));
        }
    }

    @ParameterizedTest
    @EnumSource(value = Role.class, names = {"FACULTY_ADMIN", "MAIN_REP", "SUB_REP", "STUDENT"})
    void accountsWithoutFacultyReadOnlyGeneralIncludingWithCategoryFilters(Role role) throws Exception {
        User actor = account(role, null);
        assertEquals(List.of(generalLife, generalAcademic), readIds(actor, null));
        assertEquals(List.of(generalAcademic), readIds(actor, NoticeCategory.ACADEMIC));
        assertEquals(List.of(generalLife), readIds(actor, NoticeCategory.CAMPUS_LIFE));
    }

    @Test
    void publicationPersistsAuthenticatedAuthorAndServerTimestampDespiteSpoofedFields() throws Exception {
        User victim = account(Role.STUDENT, facultyB);
        Map<String, Object> request = body("GENERAL", null);
        request.put("authorId", victim.getId());
        request.put("author", Map.of("id", victim.getId(), "email", victim.getEmail()));
        request.put("createdAt", "2000-01-01T00:00:00Z");
        Instant before = Instant.now();
        String response = mvc.perform(post("/api/v1/notices").header("Authorization", bearer(admin))
                        .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(request)))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.authorId").value(admin.getId().toString()))
                .andReturn().getResponse().getContentAsString();
        JsonNode created = json.readTree(response);
        Notice saved = notices.findById(UUID.fromString(created.get("id").asText())).orElseThrow();
        assertEquals(admin.getId(), saved.getAuthor().getId());
        assertFalse(saved.getCreatedAt().isBefore(before));
        assertNotNull(created.get("createdAt"));
    }

    @Test
    void realServiceFiltersBothCategoriesForAnAssignedReader() {
        User actor = account(Role.STUDENT, facultyA);
        assertEquals(List.of(facultyALife, facultyAAcademic, generalLife, generalAcademic),
                service.getNotices(null, actor.getEmail()).stream().map(NoticeResponseDto::getId).toList());
        assertEquals(List.of(facultyAAcademic, generalAcademic), service.getNotices(
                NoticeCategory.ACADEMIC, actor.getEmail()).stream().map(NoticeResponseDto::getId).toList());
        assertEquals(List.of(facultyALife, generalLife), service.getNotices(
                NoticeCategory.CAMPUS_LIFE, actor.getEmail()).stream().map(NoticeResponseDto::getId).toList());
    }

    @Autowired private BatchRepository batchRepository;

    @Test
    void studentsNeverSeeBatchNoticesOutsideTheirCohortOrBatch() {
        UUID degreeAi = insertDegree(facultyA, "AI");
        UUID degreeIt = insertDegree(facultyA, "IT");
        UUID aiB24 = insertBatchRow(degreeAi, "B24", "B24");
        UUID itB24 = insertBatchRow(degreeIt, "B24", "B24");
        UUID aiB25 = insertBatchRow(degreeAi, "B25", "B25");
        UUID degreeOther = insertDegree(facultyB, "AI");
        UUID otherFacultyB24 = insertBatchRow(degreeOther, "B24", "B24");

        UUID cohortB24 = insertScoped(NoticeAudience.BATCH, facultyA, null, null, "B24", 7);
        UUID aiB24Only = insertScoped(NoticeAudience.DEGREE_BATCH, facultyA, degreeAi, aiB24, null, 8);

        List<UUID> aiB24Student = visibleIds(studentIn(facultyA, aiB24));
        assertTrue(aiB24Student.contains(cohortB24), "AI-B24 student must see the B24 cohort notice");
        assertTrue(aiB24Student.contains(aiB24Only), "AI-B24 student must see the AI-B24 notice");

        List<UUID> itB24Student = visibleIds(studentIn(facultyA, itB24));
        assertTrue(itB24Student.contains(cohortB24), "IT-B24 student must see the B24 cohort notice");
        assertFalse(itB24Student.contains(aiB24Only), "IT-B24 student must NOT see the AI-B24 notice");

        List<UUID> aiB25Student = visibleIds(studentIn(facultyA, aiB25));
        assertFalse(aiB25Student.contains(cohortB24), "B25 student must NOT see a B24 cohort notice");
        assertFalse(aiB25Student.contains(aiB24Only), "B25 student must NOT see an AI-B24 notice");

        List<UUID> otherFacultyStudent = visibleIds(studentIn(facultyB, otherFacultyB24));
        assertFalse(otherFacultyStudent.contains(cohortB24), "Another faculty's B24 must NOT see this faculty's cohort notice");
        assertFalse(otherFacultyStudent.contains(aiB24Only), "Another faculty must NOT see an AI-B24 notice");
    }

    @Test
    void studentWithoutBatchNumberSeesNoCohortNotices() {
        UUID degreeAi = insertDegree(facultyA, "AI");
        UUID legacyBatch = insertBatchRow(degreeAi, "Legacy", null);
        UUID cohortB24 = insertScoped(NoticeAudience.BATCH, facultyA, null, null, "B24", 7);

        assertFalse(visibleIds(studentIn(facultyA, legacyBatch)).contains(cohortB24),
                "A student whose batch has no batch_number must NOT see cohort notices");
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

    private UUID insertScoped(NoticeAudience audience, Faculty faculty, UUID degreeId, UUID batchId,
                              String batchNumber, int hour) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO notices (id, title, content, category, audience, author_id, faculty_id,
                                     degree_id, batch_id, batch_number, created_at)
                VALUES (?, ?, 'Details', 'ACADEMIC', ?, ?, ?, ?, ?, ?, ?)
                """, id, "Scoped " + id, audience.name(), admin.getId(), faculty.getId(), degreeId, batchId,
                batchNumber, Timestamp.from(Instant.parse("2026-01-01T00:00:00Z").plusSeconds(hour * 3600L)));
        return id;
    }

    private User studentIn(Faculty faculty, UUID batchId) {
        User student = account(Role.STUDENT, faculty);
        student.setBatch(batchRepository.findById(batchId).orElseThrow());
        return users.saveAndFlush(student);
    }

    private List<UUID> visibleIds(User student) {
        return service.getNotices(NoticeCategory.ACADEMIC, student.getEmail())
                .stream().map(NoticeResponseDto::getId).toList();
    }

    private UUID insertNotice(NoticeCategory category, Faculty faculty, int hour) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO notices (id, title, content, category, audience, author_id, faculty_id, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """, id, "Seed " + id, "Details", category.name(),
                faculty == null ? NoticeAudience.GENERAL.name() : NoticeAudience.FACULTY.name(), admin.getId(),
                faculty == null ? null : faculty.getId(), Timestamp.from(Instant.parse("2026-01-01T00:00:00Z").plusSeconds(hour * 3600L)));
        return id;
    }

    private void assertConstraintRejects(String audience, UUID facultyId) throws SQLException {
        // A savepoint recovers this test's transaction after PostgreSQL rejects the invalid row.
        var connection = DataSourceUtils.getConnection(dataSource);
        var savepoint = connection.setSavepoint();
        try (var statement = connection.prepareStatement("""
                INSERT INTO notices (id, title, content, category, audience, author_id, faculty_id)
                VALUES (?, 'Invalid combination', 'Details', 'ACADEMIC', ?, ?, ?)
                """)) {
            statement.setObject(1, UUID.randomUUID());
            statement.setString(2, audience);
            statement.setObject(3, admin.getId());
            statement.setObject(4, facultyId);
            SQLException failure = assertThrows(SQLException.class, statement::executeUpdate);
            assertEquals("23514", failure.getSQLState(), "Must fail the CHECK constraint, not an unrelated SQL error");
            assertTrue(failure.getMessage().contains("ck_notice_audience_shape"));
        } finally {
            connection.rollback(savepoint);
            connection.releaseSavepoint(savepoint);
            DataSourceUtils.releaseConnection(connection, dataSource);
        }
    }

    private List<UUID> ids(List<Notice> result) { return result.stream().map(Notice::getId).toList(); }

    private User account(Role role, Faculty faculty) {
        User user = new User();
        user.setEmail(UUID.randomUUID() + "@noticeboard.test");
        user.setFirstName("Postgres");
        user.setLastName(role.name());
        user.setRole(role);
        user.setFaculty(faculty);
        user.setActivated(true);
        return users.saveAndFlush(user);
    }

    private Map<String, Object> body(String audience, UUID facultyId) {
        Map<String, Object> request = new HashMap<>();
        request.put("title", "Postgres publication");
        request.put("content", "Details");
        request.put("category", "ACADEMIC");
        request.put("audience", audience);
        request.put("facultyId", facultyId);
        return request;
    }

    private String bearer(User actor) { return "Bearer " + jwt.generateToken(actor); }

    private List<UUID> readIds(User actor, NoticeCategory category) throws Exception {
        var request = get("/api/v1/notices").header("Authorization", bearer(actor));
        if (category != null) request.param("category", category.name());
        String response = mvc.perform(request).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        List<UUID> result = new ArrayList<>();
        for (JsonNode notice : json.readTree(response)) result.add(UUID.fromString(notice.get("id").asText()));
        return result;
    }
}
