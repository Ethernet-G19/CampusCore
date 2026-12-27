package com.campuscore.backend.integration;

import com.campuscore.backend.dto.BookingRequestDto;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.repository.BatchRepository;
import com.campuscore.backend.repository.DegreeRepository;
import com.campuscore.backend.entity.Facility;
import com.campuscore.backend.entity.FacilityBooking;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.BookingStatus;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.repository.FacilityBookingRepository;
import com.campuscore.backend.repository.FacilityRepository;
import com.campuscore.backend.repository.FacultyRepository;
import com.campuscore.backend.repository.UserRepository;
import com.campuscore.backend.security.JwtService;
import com.campuscore.backend.service.BookingService;
import com.campuscore.backend.service.FacilityService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.RepeatedTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import javax.sql.DataSource;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Real PostgreSQL, Flyway, services, JWT filter and REST controllers; no storage/security mocks. */
@EnabledIfEnvironmentVariable(named = "T8B_POSTGRES_TESTS", matches = "true")
@SpringBootTest(classes = com.campuscore.backend.BackendApplication.class, properties = "logging.level.root=WARN")
@AutoConfigureMockMvc
class FacilityBookingPostgresIntegrationTest {
    @DynamicPropertySource
    static void isolatedDatabase(DynamicPropertyRegistry properties) throws Exception {
        BookingPostgresTestDatabase.configure(properties);
    }

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JwtService jwt;
    @Autowired BatchRepository batches;
    @Autowired DegreeRepository degrees;
    @Autowired FacultyRepository faculties;
    @Autowired FacilityRepository facilities;
    @Autowired FacilityBookingRepository bookings;
    @Autowired UserRepository users;
    @Autowired BookingService bookingService;
    @Autowired FacilityService facilityService;
    @Autowired JdbcTemplate jdbc;
    @Autowired DataSource dataSource;

    Faculty facultyA;
    Faculty facultyB;
    Facility roomA;
    Facility roomB;
    Map<Role, User> actors;
    User otherStudent;
    Instant start;
    Instant end;

    @BeforeEach
    void fixtures() {
        facultyA = faculties.saveAndFlush(new Faculty("T8B A " + UUID.randomUUID()));
        facultyB = faculties.saveAndFlush(new Faculty("T8B B " + UUID.randomUUID()));
        roomA = facilities.saveAndFlush(new Facility("Room A", "Block A", null, 12, facultyA));
        roomB = facilities.saveAndFlush(new Facility("Room B", "Block B", null, 12, facultyB));
        actors = new EnumMap<>(Role.class);
        for (Role role : Role.values()) actors.put(role, account(role, facultyA));
        otherStudent = account(Role.STUDENT, facultyA);
        start = LocalDate.now(ZoneOffset.UTC).plusDays(3).atTime(10, 0).toInstant(ZoneOffset.UTC);
        end = start.plusSeconds(3600);
    }

    @Test
    void freshMigrationInstallsThroughV11WithNamedExclusionConstraint() {
        assertEquals(List.of("1", "2", "3", "4", "5", "6", "6.5", "7", "8", "9", "10", "11"), jdbc.queryForList(
                "select case when success then version else 'FAILED' end from flyway_schema_history where version is not null or not success order by installed_rank", String.class));
        assertEquals(1, jdbc.queryForObject("select count(*) from pg_extension where extname='btree_gist'", Integer.class));
        assertEquals(1, jdbc.queryForObject("select count(*) from pg_constraint where conname='ex_facility_bookings_approved_overlap' and contype='x'", Integer.class));
    }

    @ParameterizedTest @EnumSource(Role.class)
    void catalogueRespectsFacultyForEveryRole(Role role) throws Exception {
        List<String> ids = ids(mvc.perform(get("/api/v1/facilities").header("Authorization", bearer(actors.get(role))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertTrue(ids.contains(roomA.getId().toString()));
        assertEquals(role == Role.SYSTEM_ADMIN, ids.contains(roomB.getId().toString()));
    }

    @ParameterizedTest @EnumSource(Role.class)
    void facilityCreationChecksAllRolesAndFacultyScope(Role role) throws Exception {
        User actor = actors.get(role);
        createFacility(actor, facultyA).andExpect(status().is(manager(role) ? 201 : 403));
        createFacility(actor, facultyB).andExpect(status().is(role == Role.SYSTEM_ADMIN ? 201 : 403));
    }

    @ParameterizedTest @EnumSource(Role.class)
    void facilityEditsCheckAllRolesAndFacultyScope(Role role) throws Exception {
        User actor = actors.get(role);
        mvc.perform(patch("/api/v1/facilities/" + roomA.getId()).header("Authorization", bearer(actor))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"capacity\":20}"))
                .andExpect(status().is(manager(role) ? 200 : 403));
        mvc.perform(patch("/api/v1/facilities/" + roomB.getId()).header("Authorization", bearer(actor))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"capacity\":20}"))
                .andExpect(status().is(role == Role.SYSTEM_ADMIN ? 200 : role == Role.FACULTY_ADMIN ? 404 : 403));
    }

    @ParameterizedTest @EnumSource(Role.class)
    void bookingRequestsCheckAllRolesAndFacultyScope(Role role) throws Exception {
        User actor = actors.get(role);
        request(actor, roomA, start, end).andExpect(status().isCreated())
                .andExpect(jsonPath("$.requesterId").value(actor.getId().toString()))
                .andExpect(jsonPath("$.status").value("PENDING"));
        request(actor, roomB, start, end).andExpect(status().is(role == Role.SYSTEM_ADMIN ? 201 : 404));
    }

    @ParameterizedTest @EnumSource(Role.class)
    void approvalAndRejectionCheckEveryRole(Role role) throws Exception {
        if (role == Role.MAIN_REP) {
            User reviewer = actors.get(role);
            assertNotEquals(reviewer.getDegree().getId(), otherStudent.getDegree().getId());
            assertNotEquals(reviewer.getBatch().getId(), otherStudent.getBatch().getId());
        }
        for (String action : List.of("approve", "reject")) {
            UUID id = pending(roomA, otherStudent, start, end);
            change(actors.get(role), id, action).andExpect(status().is(reviewer(role) ? 200 : 403));
            assertEquals(reviewer(role) ? (action.equals("approve") ? BookingStatus.APPROVED : BookingStatus.REJECTED)
                    : BookingStatus.PENDING, bookings.findById(id).orElseThrow().getStatus());
            // Release the approved slot so this test's next iteration remains independent.
            if (reviewer(role) && action.equals("approve")) change(otherStudent, id, "cancel").andExpect(status().isOk());
        }
    }

    @ParameterizedTest @EnumSource(Role.class)
    void reviewCannotCrossFacultyExceptForSystemAdmin(Role role) throws Exception {
        User requesterB = account(Role.STUDENT, facultyB);
        for (String action : List.of("approve", "reject")) {
            UUID id = pending(roomB, requesterB, start, end);
            change(actors.get(role), id, action)
                    .andExpect(status().is(role == Role.SYSTEM_ADMIN ? 200 : reviewer(role) ? 404 : 403));
            if (role != Role.SYSTEM_ADMIN) assertUnreviewed(id);
            if (role == Role.SYSTEM_ADMIN && action.equals("approve")) {
                change(requesterB, id, "cancel").andExpect(status().isOk());
            }
        }
    }

    @ParameterizedTest @EnumSource(Role.class)
    void pendingQueueHasRoleAndFacultyIsolation(Role role) throws Exception {
        UUID own = pending(roomA, otherStudent, start, end);
        UUID foreign = pending(roomB, account(Role.STUDENT, facultyB), start, end);
        var result = mvc.perform(get("/api/v1/bookings/pending").header("Authorization", bearer(actors.get(role))))
                .andExpect(status().is(reviewer(role) ? 200 : 403));
        if (reviewer(role)) {
            List<String> ids = ids(result.andReturn().getResponse().getContentAsString());
            assertTrue(ids.contains(own.toString()));
            assertEquals(role == Role.SYSTEM_ADMIN, ids.contains(foreign.toString()));
        }
    }

    @ParameterizedTest @EnumSource(Role.class)
    void cancellationIsOwnedForEveryRoleWithoutAdminOverride(Role role) throws Exception {
        User actor = actors.get(role);
        UUID own = pending(roomA, actor, start, end);
        change(actor, own, "cancel").andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CANCELLED"));
        UUID someoneElses = pending(roomA, otherStudent, start, end);
        change(actor, someoneElses, "cancel").andExpect(status().isForbidden());
        assertEquals(BookingStatus.PENDING, bookings.findById(someoneElses).orElseThrow().getStatus());
    }

    @Test
    void mineAndClientSpoofingCannotSelectOtherAccountsOrSetWorkflowFields() throws Exception {
        UUID victims = pending(roomA, otherStudent, start, end);
        User actor = actors.get(Role.STUDENT);
        String payload = json.writeValueAsString(Map.of("facilityId", roomA.getId(), "startTime", start,
                "endTime", end, "purpose", "Study", "status", "APPROVED", "requesterId", otherStudent.getId(),
                "reviewerId", actors.get(Role.SYSTEM_ADMIN).getId()));
        mvc.perform(post("/api/v1/bookings").header("Authorization", bearer(actor)).contentType(MediaType.APPLICATION_JSON).content(payload))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.requesterId").value(actor.getId().toString()))
                .andExpect(jsonPath("$.status").value("PENDING")).andExpect(jsonPath("$.reviewerId").isEmpty());
        List<String> mine = ids(mvc.perform(get("/api/v1/bookings/me").param("requesterId", otherStudent.getId().toString())
                        .header("Authorization", bearer(actor))).andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertEquals(1, mine.size());
        assertFalse(mine.contains(victims.toString()));
    }

    @Test
    void serviceAuthorizationCannotBeBypassedByCallingItDirectly() {
        UUID id = pending(roomA, otherStudent, start, end);
        for (Role role : List.of(Role.SUB_REP, Role.STUDENT)) {
            assertThrows(AccessDeniedException.class, () -> bookingService.approve(id, actors.get(role).getEmail()));
            assertThrows(AccessDeniedException.class, () -> bookingService.reject(id, actors.get(role).getEmail()));
            assertThrows(AccessDeniedException.class, () -> bookingService.pending(actors.get(role).getEmail()));
        }
        for (Role role : List.of(Role.MAIN_REP, Role.SUB_REP, Role.STUDENT)) {
            assertThrows(AccessDeniedException.class, () -> facilityService.create(
                    new com.campuscore.backend.dto.FacilityRequestDto("Room", "A", null, 12, facultyA.getId()), actors.get(role).getEmail()));
        }
        assertEquals(BookingStatus.PENDING, bookings.findById(id).orElseThrow().getStatus());
    }

    @ParameterizedTest @EnumSource(value = Role.class, names = {"FACULTY_ADMIN", "MAIN_REP", "SUB_REP", "STUDENT"})
    void unassignedAccountsCannotBrowseOrRequestFacilities(Role role) throws Exception {
        User actor = account(role, null);
        mvc.perform(get("/api/v1/facilities").header("Authorization", bearer(actor))).andExpect(status().isForbidden());
        request(actor, roomA, start, end).andExpect(status().isForbidden());
        if (role == Role.FACULTY_ADMIN) createFacility(actor, facultyA).andExpect(status().isForbidden());
    }

    @Test
    void staleJwtCannotRetainOldRoleOrFacultyAndDisabledAccountIsDenied() throws Exception {
        User admin = actors.get(Role.FACULTY_ADMIN);
        String old = bearer(admin);
        UUID id = pending(roomA, otherStudent, start, end);
        admin.setRole(Role.STUDENT); users.saveAndFlush(admin);
        mvc.perform(patch("/api/v1/bookings/" + id + "/approve").header("Authorization", old)).andExpect(status().isForbidden());
        admin.setRole(Role.FACULTY_ADMIN); admin.setFaculty(facultyB); users.saveAndFlush(admin);
        mvc.perform(patch("/api/v1/bookings/" + id + "/approve").header("Authorization", old)).andExpect(status().isNotFound());
        admin.setActivated(false); users.saveAndFlush(admin);
        mvc.perform(get("/api/v1/facilities").header("Authorization", old)).andExpect(status().isUnauthorized());
        assertEquals(BookingStatus.PENDING, bookings.findById(id).orElseThrow().getStatus());
    }

    @Test
    void missingMalformedAndUnrecognizedOperationsStaySecured() throws Exception {
        mvc.perform(get("/api/v1/facilities")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/bookings").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/bookings/me").header("Authorization", "Bearer invalid")).andExpect(status().isUnauthorized());
        mvc.perform(delete("/api/v1/facilities/" + roomA.getId()).header("Authorization", bearer(actors.get(Role.SYSTEM_ADMIN))))
                .andExpect(status().isForbidden());
    }

    @ParameterizedTest @ValueSource(strings = {"approve", "reject", "cancel"})
    void terminalStatusCannotBeReopenedOrRepeated(String action) throws Exception {
        UUID id = pending(roomA, otherStudent, start, end);
        change(actors.get(Role.FACULTY_ADMIN), id, "reject").andExpect(status().isOk());
        change(action.equals("cancel") ? otherStudent : actors.get(Role.FACULTY_ADMIN), id, action)
                .andExpect(status().isConflict());
        assertEquals(BookingStatus.REJECTED, bookings.findById(id).orElseThrow().getStatus());
    }

    @Test
    void pastRangesAndPrecisionCollapsedRangesAre400AndElapsedRequestsCannotBeApprovedOrCancelled() throws Exception {
        User student = actors.get(Role.STUDENT);
        request(student, roomA, Instant.now().minusSeconds(60), end).andExpect(status().isBadRequest());
        request(student, roomA, end, start).andExpect(status().isBadRequest());
        request(student, roomA, start, start).andExpect(status().isBadRequest());
        request(student, roomA, start.plusNanos(1), start.plusNanos(2)).andExpect(status().isBadRequest());
        UUID elapsed = pending(roomA, student, Instant.now().minusSeconds(3600), Instant.now().minusSeconds(1800));
        change(actors.get(Role.SYSTEM_ADMIN), elapsed, "approve").andExpect(status().isBadRequest());
        change(student, elapsed, "cancel").andExpect(status().isConflict());
        change(actors.get(Role.SYSTEM_ADMIN), elapsed, "reject").andExpect(status().isOk());
    }

    @Test
    void inactiveFacilitiesBlockNewRequestsAndApprovalButStillAllowCancellation() throws Exception {
        UUID id = pending(roomA, otherStudent, start, end);
        mvc.perform(patch("/api/v1/facilities/" + roomA.getId()).header("Authorization", bearer(actors.get(Role.FACULTY_ADMIN)))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"active\":false}"))
                .andExpect(status().isOk());
        request(otherStudent, roomA, start, end).andExpect(status().isConflict());
        change(actors.get(Role.FACULTY_ADMIN), id, "approve").andExpect(status().isConflict());
        change(otherStudent, id, "cancel").andExpect(status().isOk());
    }

    @Test
    void approvedBookingCannotBeRejectedAndReviewMetadataSurvivesCancellation() throws Exception {
        UUID id = pending(roomA, otherStudent, start, end);
        User reviewer = actors.get(Role.FACULTY_ADMIN);
        change(reviewer, id, "approve").andExpect(status().isOk())
                .andExpect(jsonPath("$.reviewerId").value(reviewer.getId().toString())).andExpect(jsonPath("$.reviewedAt").isNotEmpty());
        change(reviewer, id, "reject").andExpect(status().isConflict());
        change(otherStudent, id, "cancel").andExpect(status().isOk())
                .andExpect(jsonPath("$.reviewerId").value(reviewer.getId().toString()));
    }

    @Test
    void rejectedAndCancelledRecordsDoNotReserveAvailabilityOrBlockLaterApproval() throws Exception {
        UUID rejected = pending(roomA, otherStudent, start, end);
        UUID cancelled = pending(roomA, otherStudent, start, end);
        change(actors.get(Role.SYSTEM_ADMIN), rejected, "reject").andExpect(status().isOk());
        change(otherStudent, cancelled, "cancel").andExpect(status().isOk());
        availability(otherStudent, roomA, start.atOffset(ZoneOffset.UTC).toLocalDate(), "UTC")
                .andExpect(status().isOk()).andExpect(jsonPath("$.busyRanges").isEmpty());
        UUID valid = pending(roomA, otherStudent, start, end);
        change(actors.get(Role.SYSTEM_ADMIN), valid, "approve").andExpect(status().isOk());
        request(otherStudent, roomA, start, end).andExpect(status().isConflict());
    }

    @Test
    void backToBackApprovalsBothSucceed() throws Exception {
        UUID first = pending(roomA, otherStudent, start, end);
        UUID second = pending(roomA, otherStudent, end, end.plusSeconds(3600));
        change(actors.get(Role.FACULTY_ADMIN), first, "approve").andExpect(status().isOk());
        change(actors.get(Role.FACULTY_ADMIN), second, "approve").andExpect(status().isOk());
    }

    @Test
    void directSqlInsertAndRangeUpdatesCannotBypassDatabaseConstraints() throws Exception {
        UUID existing = pending(roomA, otherStudent, start, end);
        change(actors.get(Role.SYSTEM_ADMIN), existing, "approve").andExpect(status().isOk());
        try (var connection = dataSource.getConnection(); var insert = connection.prepareStatement("""
                insert into facility_bookings(id, facility_id, requester_id, reviewer_id, purpose, start_time, end_time, status, reviewed_at)
                values (?, ?, ?, ?, 'Direct insert', ?, ?, 'APPROVED', now())
                """)) {
            insert.setObject(1, UUID.randomUUID()); insert.setObject(2, roomA.getId());
            insert.setObject(3, otherStudent.getId()); insert.setObject(4, actors.get(Role.SYSTEM_ADMIN).getId());
            insert.setTimestamp(5, java.sql.Timestamp.from(start)); insert.setTimestamp(6, java.sql.Timestamp.from(end));
            assertEquals("23P01", assertThrows(SQLException.class, insert::executeUpdate).getSQLState());
        }
        UUID pending = pending(roomA, otherStudent, start, end);
        try (var connection = dataSource.getConnection(); var update = connection.prepareStatement("update facility_bookings set end_time=start_time where id=?")) {
            update.setObject(1, pending);
            assertEquals("23514", assertThrows(SQLException.class, update::executeUpdate).getSQLState());
        }
    }

    @Test
    void simultaneousDecisionsOnSameBookingCannotOverwriteTheWinner() throws Exception {
        UUID id = pending(roomA, otherStudent, start, end);
        CyclicBarrier barrier = new CyclicBarrier(2);
        try (var workers = Executors.newFixedThreadPool(2)) {
            var tasks = List.of("approve", "reject").stream().map(action -> workers.submit(() -> {
                barrier.await(5, TimeUnit.SECONDS);
                return change(actors.get(Role.SYSTEM_ADMIN), id, action).andReturn().getResponse().getStatus();
            })).toList();
            List<Integer> statuses = List.of(tasks.get(0).get(15, TimeUnit.SECONDS), tasks.get(1).get(15, TimeUnit.SECONDS));
            assertEquals(List.of(200, 409), statuses.stream().sorted().toList());
        }
        assertNotEquals(BookingStatus.PENDING, bookings.findById(id).orElseThrow().getStatus());
    }

    @Test
    void availabilityRejectsMissingMalformedAndSkippedCalendarDates() throws Exception {
        String path = "/api/v1/facilities/" + roomA.getId() + "/availability";
        mvc.perform(get(path).header("Authorization", bearer(otherStudent))).andExpect(status().isBadRequest());
        mvc.perform(get(path).param("date", "2026-02-30").header("Authorization", bearer(otherStudent)))
                .andExpect(status().isBadRequest());
        availability(otherStudent, roomA, LocalDate.parse("2011-12-30"), "Pacific/Apia").andExpect(status().isBadRequest());
        mvc.perform(get("/api/v1/facilities/not-a-uuid/availability").param("date", "2026-11-30")
                        .header("Authorization", bearer(otherStudent))).andExpect(status().isBadRequest());
    }

    @RepeatedTest(5)
    void simultaneousOverlappingHttpApprovalsYieldExactlyOneApprovalAndOneClean409() throws Exception {
        UUID first = pending(roomA, otherStudent, start, end);
        UUID second = pending(roomA, otherStudent, start.plusSeconds(900), end.plusSeconds(900));
        CyclicBarrier barrier = new CyclicBarrier(2);
        try (var workers = Executors.newFixedThreadPool(2)) {
            var tasks = List.of(first, second).stream().map(id -> workers.submit(() -> {
                barrier.await(5, TimeUnit.SECONDS);
                return change(actors.get(id.equals(first) ? Role.MAIN_REP : Role.FACULTY_ADMIN), id, "approve").andReturn().getResponse();
            })).toList();
            List<Integer> statuses = new ArrayList<>();
            for (var task : tasks) {
                var response = task.get(15, TimeUnit.SECONDS);
                statuses.add(response.getStatus());
                if (response.getStatus() == 409) {
                    assertEquals("The facility already has an approved booking in this time range",
                            json.readTree(response.getContentAsString()).get("message").asText());
                    assertFalse(response.getContentAsString().contains("SQL"));
                }
            }
            assertEquals(List.of(200, 409), statuses.stream().sorted().toList());
        }
        assertEquals(1, jdbc.queryForObject("select count(*) from facility_bookings where facility_id=? and status='APPROVED'", Integer.class, roomA.getId()));
        assertEquals(1, jdbc.queryForObject("select count(*) from facility_bookings where facility_id=? and status='PENDING'", Integer.class, roomA.getId()));
    }

    @Test
    void concurrentDirectSqlWritesCannotBypassExclusionConstraint() throws Exception {
        UUID first = pending(roomA, otherStudent, start, end);
        UUID second = pending(roomA, otherStudent, start, end);
        try (var firstConnection = dataSource.getConnection(); var workers = Executors.newSingleThreadExecutor()) {
            firstConnection.setAutoCommit(false);
            try (var update = firstConnection.prepareStatement("update facility_bookings set status='APPROVED', reviewer_id=?, reviewed_at=now() where id=?")) {
                update.setObject(1, actors.get(Role.SYSTEM_ADMIN).getId()); update.setObject(2, first); update.executeUpdate();
            }
            CountDownLatch attempted = new CountDownLatch(1);
            var result = workers.submit(() -> {
                try (var connection = dataSource.getConnection(); var update = connection.prepareStatement(
                        "update facility_bookings set status='APPROVED', reviewer_id=?, reviewed_at=now() where id=?")) {
                    update.setQueryTimeout(10);
                    update.setObject(1, actors.get(Role.SYSTEM_ADMIN).getId()); update.setObject(2, second);
                    attempted.countDown();
                    update.executeUpdate();
                    return "unexpected success";
                } catch (SQLException ex) { return ex.getSQLState(); }
            });
            assertTrue(attempted.await(5, TimeUnit.SECONDS));
            firstConnection.commit();
            assertEquals("23P01", result.get(15, TimeUnit.SECONDS));
        }
        assertEquals(BookingStatus.PENDING, bookings.findById(second).orElseThrow().getStatus());
    }

    @Test
    void repositoryWritePathAlsoCannotApproveAnOverlap() throws Exception {
        UUID first = pending(roomA, otherStudent, start, end);
        UUID second = pending(roomA, otherStudent, start, end);
        change(actors.get(Role.SYSTEM_ADMIN), first, "approve").andExpect(status().isOk());
        FacilityBooking alternativeWrite = bookings.findById(second).orElseThrow();
        alternativeWrite.review(BookingStatus.APPROVED, actors.get(Role.SYSTEM_ADMIN), Instant.now());
        var failure = assertThrows(org.springframework.dao.DataIntegrityViolationException.class, () -> bookings.saveAndFlush(alternativeWrite));
        // Verify Hibernate's actual PostgreSQL constraint metadata reaches the safe 409 translator.
        StringBuilder metadata = new StringBuilder();
        for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
            metadata.append(cause.getClass().getName());
            if (cause instanceof org.hibernate.exception.ConstraintViolationException constraint) {
                metadata.append(" constraint=").append(constraint.getConstraintName()).append(" state=").append(constraint.getSQLState());
            }
            metadata.append('\n');
        }
        assertEquals(409, new com.campuscore.backend.exception.BookingExceptionHandler().integrity(failure).getStatusCode().value(), metadata.toString());
        assertEquals(BookingStatus.PENDING, bookings.findById(second).orElseThrow().getStatus());
    }

    @Test
    void availabilityClipsAtMidnightHonorsZoneAndDoesNotExposePurposeOrRequester() throws Exception {
        LocalDate day = start.atOffset(ZoneOffset.UTC).toLocalDate();
        Instant midnight = day.atStartOfDay().toInstant(ZoneOffset.UTC);
        UUID id = pending(roomA, otherStudent, midnight.minusSeconds(3600), midnight.plusSeconds(3600));
        change(actors.get(Role.SYSTEM_ADMIN), id, "approve").andExpect(status().isOk());
        String output = availability(otherStudent, roomA, day, "UTC").andExpect(status().isOk())
                .andExpect(jsonPath("$.busyRanges[0].startTime").value(midnight.toString()))
                .andExpect(jsonPath("$.busyRanges[0].endTime").value(midnight.plusSeconds(3600).toString()))
                .andReturn().getResponse().getContentAsString();
        assertFalse(output.contains("purpose")); assertFalse(output.contains("requester"));
        availability(otherStudent, roomA, day, "Asia/Colombo").andExpect(status().isOk())
                .andExpect(jsonPath("$.busyRanges[0].startTime").value(midnight.minusSeconds(3600).toString()));
        availability(otherStudent, roomA, day, "invalid/zone").andExpect(status().isBadRequest());
        availability(otherStudent, roomB, day, "UTC").andExpect(status().isNotFound());
    }

    @Test
    void partialUpdateCannotMoveFacultyAndInvalidFieldsAre400() throws Exception {
        User admin = actors.get(Role.FACULTY_ADMIN);
        mvc.perform(patch("/api/v1/facilities/" + roomA.getId()).header("Authorization", bearer(admin))
                        .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of("name", "Renamed", "facultyId", facultyB.getId()))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.facultyId").value(facultyA.getId().toString()));
        for (String invalid : List.of("{}", "{\"name\":\" \"}", "{\"capacity\":0}")) {
            mvc.perform(patch("/api/v1/facilities/" + roomA.getId()).header("Authorization", bearer(admin))
                            .contentType(MediaType.APPLICATION_JSON).content(invalid)).andExpect(status().isBadRequest());
        }
    }

    @Test
    void requesterDisplayNameIsLimitedToAuthorizedScopedReviewQueue() throws Exception {
        otherStudent.setFirstName("  Amal  "); otherStudent.setLastName("Perera"); users.saveAndFlush(otherStudent);
        UUID id = pending(roomA, otherStudent, start, end);
        User foreignAdmin = account(Role.FACULTY_ADMIN, facultyB);
        for (Role role : List.of(Role.SYSTEM_ADMIN, Role.FACULTY_ADMIN, Role.MAIN_REP)) {
            String output = mvc.perform(get("/api/v1/bookings/pending").header("Authorization", bearer(actors.get(role))))
                    .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
            JsonNode row = null;
            for (JsonNode item : json.readTree(output)) if (item.get("id").asText().equals(id.toString())) row = item;
            assertNotNull(row); assertEquals("Amal Perera", row.get("requesterName").asText());
            assertFalse(row.has("email")); assertFalse(row.has("requester")); assertFalse(row.has("password"));
            assertFalse(output.contains(otherStudent.getEmail()));
        }
        String foreign = mvc.perform(get("/api/v1/bookings/pending").header("Authorization", bearer(foreignAdmin)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertFalse(foreign.contains(id.toString())); assertFalse(foreign.contains("Amal Perera"));
        for (Role role : List.of(Role.SUB_REP, Role.STUDENT)) {
            mvc.perform(get("/api/v1/bookings/pending").header("Authorization", bearer(actors.get(role))))
                    .andExpect(status().isForbidden());
        }
    }

    @Test
    void displayNameIsAbsentFromPersonalAndMutationResponses() throws Exception {
        User student = actors.get(Role.STUDENT);
        String output = request(student, roomA, start, end).andExpect(status().isCreated())
                .andExpect(jsonPath("$.requesterName").doesNotExist()).andReturn().getResponse().getContentAsString();
        UUID id = UUID.fromString(json.readTree(output).get("id").asText());
        String mine = mvc.perform(get("/api/v1/bookings/me").header("Authorization", bearer(student)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertFalse(mine.contains("requesterName")); assertFalse(mine.contains(student.getEmail()));
        change(actors.get(Role.FACULTY_ADMIN), id, "approve").andExpect(status().isOk())
                .andExpect(jsonPath("$.requesterName").doesNotExist());
    }

    @ParameterizedTest @EnumSource(value = Role.class, names = {"SYSTEM_ADMIN", "FACULTY_ADMIN"})
    void administratorsRetainReviewOfTheirOwnRequests(Role role) throws Exception {
        User admin = actors.get(role);
        for (String action : List.of("approve", "reject")) {
            UUID id = pending(roomA, admin, start, end);
            assertTrue(ids(mvc.perform(get("/api/v1/bookings/pending").header("Authorization", bearer(admin)))
                    .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).contains(id.toString()));
            change(admin, id, action).andExpect(status().isOk());
        }
    }

    @Test
    void mainRepCannotReviewOwnBookingEvenThroughDirectServiceCalls() throws Exception {
        User actor = actors.get(Role.MAIN_REP);
        UUID own = pending(roomA, actor, start, end);
        assertFalse(ids(mvc.perform(get("/api/v1/bookings/pending").header("Authorization", bearer(actor)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).contains(own.toString()));
        assertTrue(ids(mvc.perform(get("/api/v1/bookings/me").header("Authorization", bearer(actor)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).contains(own.toString()));
        assertThrows(AccessDeniedException.class, () -> bookingService.approve(own, actor.getEmail()));
        assertThrows(AccessDeniedException.class, () -> bookingService.reject(own, actor.getEmail()));
        for (String action : List.of("approve", "reject")) change(actor, own, action).andExpect(status().isForbidden());
        assertUnreviewed(own);
    }

    @ParameterizedTest
    @ValueSource(strings = {"missing faculty", "missing degree", "missing batch", "different degree", "different faculty"})
    void invalidMainRepAssignmentDeniesQueueAndBothDecisions(String scenario) throws Exception {
        User actor = actors.get(Role.MAIN_REP);
        String token = bearer(actor);
        switch (scenario) {
            case "missing faculty" -> actor.setFaculty(null);
            case "missing degree" -> actor.setDegree(null);
            case "missing batch" -> actor.setBatch(null);
            case "different degree" -> actor.setDegree(otherStudent.getDegree());
            case "different faculty" -> actor.setFaculty(facultyB);
            default -> throw new AssertionError(scenario);
        }
        users.saveAndFlush(actor);
        UUID id = pending(roomA, otherStudent, start, end);
        mvc.perform(get("/api/v1/bookings/pending").header("Authorization", token)).andExpect(status().isForbidden());
        for (String action : List.of("approve", "reject")) {
            mvc.perform(patch("/api/v1/bookings/" + id + "/" + action).header("Authorization", token))
                    .andExpect(status().isForbidden());
        }
        assertUnreviewed(id);
    }

    private void assertUnreviewed(UUID id) {
        FacilityBooking booking = bookings.findById(id).orElseThrow();
        assertEquals(BookingStatus.PENDING, booking.getStatus());
        assertNull(booking.getReviewer());
        assertNull(booking.getReviewedAt());
    }

    private User account(Role role, Faculty faculty) {
        User user = new User();
        user.setEmail(UUID.randomUUID() + "@t8b.test"); user.setFirstName("T8B"); user.setLastName(role.name());
        user.setRole(role); user.setFaculty(faculty); user.setActivated(true);
        if (faculty != null && (role == Role.MAIN_REP || role == Role.STUDENT)) {
            Degree degree = degrees.saveAndFlush(new Degree("Degree " + UUID.randomUUID(), faculty));
            user.setDegree(degree);
            user.setBatch(batches.saveAndFlush(new Batch("Batch", "2026", degree)));
        }
        return users.saveAndFlush(user);
    }
    private UUID pending(Facility facility, User requester, Instant begin, Instant finish) {
        return bookings.saveAndFlush(new FacilityBooking(facility, requester, begin.truncatedTo(ChronoUnit.MICROS),
                finish.truncatedTo(ChronoUnit.MICROS), "Private study purpose")).getId();
    }
    private String bearer(User actor) { return "Bearer " + jwt.generateToken(actor); }
    private boolean reviewer(Role role) { return manager(role) || role == Role.MAIN_REP; }
    private boolean manager(Role role) { return role == Role.SYSTEM_ADMIN || role == Role.FACULTY_ADMIN; }
    private ResultActions change(User actor, UUID id, String action) throws Exception {
        return mvc.perform(patch("/api/v1/bookings/" + id + "/" + action).header("Authorization", bearer(actor)));
    }
    private ResultActions request(User actor, Facility room, Instant begin, Instant finish) throws Exception {
        return mvc.perform(post("/api/v1/bookings").header("Authorization", bearer(actor)).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(new BookingRequestDto(room.getId(), begin, finish, "Study group"))));
    }
    private ResultActions createFacility(User actor, Faculty faculty) throws Exception {
        return mvc.perform(post("/api/v1/facilities").header("Authorization", bearer(actor)).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("name", "New room", "location", "A", "capacity", 10, "facultyId", faculty.getId()))));
    }
    private ResultActions availability(User actor, Facility room, LocalDate date, String zone) throws Exception {
        return mvc.perform(get("/api/v1/facilities/" + room.getId() + "/availability").param("date", date.toString()).param("zone", zone)
                .header("Authorization", bearer(actor)));
    }
    private List<String> ids(String output) throws Exception {
        List<String> result = new ArrayList<>();
        for (JsonNode row : json.readTree(output)) result.add(row.get("id").asText());
        return result;
    }
}
