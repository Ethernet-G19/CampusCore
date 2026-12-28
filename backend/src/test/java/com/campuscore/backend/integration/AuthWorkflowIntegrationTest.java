package com.campuscore.backend.integration;

import com.campuscore.backend.BackendApplication;
import com.campuscore.backend.entity.*;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.repository.*;
import com.campuscore.backend.util.SecurityUtils;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.mail.Multipart;
import jakarta.mail.Part;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import java.nio.file.*;
import java.security.SecureRandom;
import java.sql.DriverManager;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@EnabledIfEnvironmentVariable(named = "IAM_INTEGRATION_TESTS", matches = "true")
@SpringBootTest(classes = BackendApplication.class, webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = {"debug=false", "logging.level.root=WARN", "logging.level.org.springframework=WARN", "logging.level.org.hibernate=WARN"})
class AuthWorkflowIntegrationTest {
    private static final String SCHEMA = "iam_review_" + UUID.randomUUID().toString().replace("-", "");
    private static final String URL = System.getenv().getOrDefault("IAM_TEST_DB_URL", "jdbc:postgresql://localhost:5432/postgres");
    private static final String DB_USER = System.getenv().getOrDefault("IAM_TEST_DB_USER", "postgres");
    private static final String DB_PASSWORD = System.getenv().getOrDefault("IAM_TEST_DB_PASSWORD", "");
    private static final String PASSWORD = "Registration-" + UUID.randomUUID();
    private static final String KEY;
    static { byte[] bytes = new byte[64]; new SecureRandom().nextBytes(bytes); KEY = Base64.getEncoder().encodeToString(bytes); }

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry properties) throws Exception {
        try (var connection = DriverManager.getConnection(URL, DB_USER, DB_PASSWORD); var sql = connection.createStatement()) {
            sql.execute("CREATE SCHEMA " + SCHEMA);
        }
        properties.add("spring.datasource.url", () -> URL + (URL.contains("?") ? "&" : "?") + "currentSchema=" + SCHEMA);
        properties.add("spring.datasource.username", () -> DB_USER);
        properties.add("spring.datasource.password", () -> DB_PASSWORD);
        properties.add("spring.flyway.default-schema", () -> SCHEMA);
        properties.add("application.security.jwt.secret-key", () -> KEY);
    }
    @AfterAll static void cleanup() throws Exception {
        assertTrue(SCHEMA.matches("iam_review_[a-f0-9]{32}"));
        try (var connection = DriverManager.getConnection(URL, DB_USER, DB_PASSWORD); var sql = connection.createStatement()) {
            sql.execute("DROP SCHEMA " + SCHEMA + " CASCADE");
        }
    }
    @org.springframework.boot.test.web.server.LocalServerPort int port;
    @Autowired TestRestTemplate http;
    @Autowired ObjectMapper json;
    @Autowired UserRepository users;
    @Autowired FacultyRepository faculties;
    @Autowired DegreeRepository degrees;
    @Autowired BatchRepository batches;
    @Autowired MagicLinkTokenRepository invitations;
    @Autowired PasswordEncoder passwords;
    @Autowired JdbcTemplate jdbc;
    @MockitoBean JavaMailSender mail;

    User account(Role role) {
        User user = new User(); user.setEmail(UUID.randomUUID() + "@uom.lk");
        user.setFirstName("Integration"); user.setLastName("Reviewer"); user.setRole(role);
        user.setActivated(true); user.setPassword(passwords.encode(PASSWORD));
        return users.saveAndFlush(user);
    }
    ResponseEntity<String> post(String path, Object body, String jwt) {
        HttpHeaders headers = new HttpHeaders(); headers.setContentType(MediaType.APPLICATION_JSON);
        if (jwt != null) headers.setBearerAuth(jwt);
        return http.exchange(path, HttpMethod.POST, new HttpEntity<>(body, headers), String.class);
    }
    JsonNode ok(ResponseEntity<String> response) throws Exception {
        assertEquals(200, response.getStatusCode().value(), response.getBody());
        return json.readTree(response.getBody());
    }
    JsonNode login(User user) throws Exception {
        return ok(post("/api/v1/auth/login", Map.of("email", user.getEmail().toUpperCase(), "password", PASSWORD), null));
    }
    Map<String, String> registration(String token, String password) {
        return Map.of("token", token, "firstName", "Registered", "lastName", "User", "password", password);
    }
    String invitation(String email, Role role, Faculty faculty, Batch batch, Instant expiry) {
        String raw = UUID.randomUUID().toString(); MagicLinkToken token = new MagicLinkToken();
        token.setTokenHash(SecurityUtils.hashToken(raw)); token.setEmail(email); token.setAssignedRole(role);
        token.setFaculty(faculty); token.setBatch(batch); token.setExpiresAt(expiry); invitations.saveAndFlush(token);
        return raw;
    }
    String content(Part part) throws Exception {
        Object body = part.getContent(); if (body instanceof String text) return text;
        StringBuilder text = new StringBuilder();
        if (body instanceof Multipart multi) for (int i=0;i<multi.getCount();i++) text.append(content(multi.getBodyPart(i)));
        return text.toString();
    }
    String registrationToken(MimeMessage message) throws Exception {
        var match = Pattern.compile("/register\\?token=([a-f0-9-]+)").matcher(content(message));
        assertTrue(match.find(), "Email must contain registration URL");
        return match.group(1);
    }

    @Test void resendInvalidatesOldLinkAndReplacementLinkRedeems() throws Exception {
        when(mail.createMimeMessage()).thenAnswer(call -> new MimeMessage((jakarta.mail.Session)null));
        User admin = account(Role.SYSTEM_ADMIN);
        Faculty faculty = faculties.saveAndFlush(new Faculty(null, "Resend " + UUID.randomUUID()));
        Degree degree = degrees.saveAndFlush(new Degree(null, "Degree", faculty));
        Batch batch = batches.saveAndFlush(new Batch(null, "Batch", "2026", degree));
        String email = UUID.randomUUID() + "@uom.lk";
        String oldToken = invitation(email, Role.STUDENT, faculty, batch, Instant.now().plusSeconds(3600));

        ok(post("/api/v1/admin/invitations/resend", Map.of("email", email),
                login(admin).get("accessToken").asText()));

        ArgumentCaptor<MimeMessage> message = ArgumentCaptor.forClass(MimeMessage.class);
        verify(mail).send(message.capture());
        String newToken = registrationToken(message.getValue());
        assertNotEquals(oldToken, newToken);
        assertEquals(409, post("/api/v1/auth/magic-link/redeem", registration(oldToken, PASSWORD), null)
                .getStatusCode().value());
        ok(post("/api/v1/auth/magic-link/redeem", registration(newToken, PASSWORD), null));
        assertTrue(users.findByEmailIgnoreCase(email).orElseThrow().isActivated());
    }

    @Test void overlappingRedemptionHasOneSuccessAndLeavesTokenAndAccountUsedOnce() throws Exception {
        User admin = account(Role.SYSTEM_ADMIN);
        Faculty faculty = faculties.saveAndFlush(new Faculty(null, "Concurrent " + UUID.randomUUID()));
        Degree degree = degrees.saveAndFlush(new Degree(null, "Degree", faculty));
        Batch batch = batches.saveAndFlush(new Batch(null, "Batch", "2026", degree));
        String email = UUID.randomUUID() + "@uom.lk";
        String token = invitation(email, Role.STUDENT, faculty, batch, Instant.now().plusSeconds(3600));

        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<ResponseEntity<String>> one = pool.submit(() -> {
                ready.countDown();
                start.await();
                return post("/api/v1/auth/magic-link/redeem", registration(token, PASSWORD), null);
            });
            Future<ResponseEntity<String>> two = pool.submit(() -> {
                ready.countDown();
                start.await();
                return post("/api/v1/auth/magic-link/redeem", registration(token, PASSWORD), null);
            });
            ready.await();
            start.countDown();
            int successes = 0;
            int replays = 0;
            for (Future<ResponseEntity<String>> future : List.of(one, two)) {
                int status = future.get().getStatusCode().value();
                if (status == 200) successes++;
                if (status == 409) replays++;
            }
            assertEquals(1, successes);
            assertEquals(1, replays);
        } finally {
            pool.shutdownNow();
        }

        MagicLinkToken used = invitations.findByTokenHash(SecurityUtils.hashToken(token)).orElseThrow();
        assertTrue(used.isUsed());
        User activated = users.findByEmailIgnoreCase(email).orElseThrow();
        assertTrue(activated.isActivated());
        assertEquals(Role.STUDENT, activated.getRole());
    }

    @Test void overlappingResendAndRedemptionCannotLeaveActivatedAccountWithPendingInvitation() throws Exception {
        when(mail.createMimeMessage()).thenAnswer(call -> new MimeMessage((jakarta.mail.Session)null));
        User admin = account(Role.SYSTEM_ADMIN);
        Faculty faculty = faculties.saveAndFlush(new Faculty(null, "Resend race " + UUID.randomUUID()));
        Degree degree = degrees.saveAndFlush(new Degree(null, "Degree", faculty));
        Batch batch = batches.saveAndFlush(new Batch(null, "Batch", "2026", degree));
        String email = UUID.randomUUID() + "@uom.lk";
        String token = invitation(email, Role.STUDENT, faculty, batch, Instant.now().plusSeconds(3600));

        CountDownLatch deliveryStarted = new CountDownLatch(1);
        CountDownLatch allowDeliveryToFinish = new CountDownLatch(1);
        CountDownLatch redemptionStarted = new CountDownLatch(1);
        doAnswer(call -> {
            deliveryStarted.countDown();
            assertTrue(allowDeliveryToFinish.await(15, TimeUnit.SECONDS));
            return null;
        }).when(mail).send(any(MimeMessage.class));

        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            String adminJwt = login(admin).get("accessToken").asText();
            Future<ResponseEntity<String>> resend = pool.submit(() ->
                    post("/api/v1/admin/invitations/resend", Map.of("email", email), adminJwt));
            assertTrue(deliveryStarted.await(5, TimeUnit.SECONDS));
            Future<ResponseEntity<String>> redemption = pool.submit(() -> {
                redemptionStarted.countDown();
                return post("/api/v1/auth/magic-link/redeem", registration(token, PASSWORD), null);
            });
            assertTrue(redemptionStarted.await(5, TimeUnit.SECONDS));
            boolean waitingForInvitationLock = false;
            long lockDeadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
            while (System.nanoTime() < lockDeadline && !waitingForInvitationLock) {
                waitingForInvitationLock = Boolean.TRUE.equals(jdbc.queryForObject("""
                        SELECT EXISTS (
                            SELECT 1 FROM pg_stat_activity
                            WHERE datname = current_database()
                              AND wait_event_type = 'Lock'
                              AND state = 'active'
                              AND query ILIKE '%pg_advisory_xact_lock%'
                        )
                        """, Boolean.class));
                if (!waitingForInvitationLock) Thread.sleep(10);
            }
            assertTrue(waitingForInvitationLock, "Redemption should be blocked on the resend-held invitation lock.");
            allowDeliveryToFinish.countDown();

            assertEquals(200, resend.get(5, TimeUnit.SECONDS).getStatusCode().value());
            assertEquals(409, redemption.get(5, TimeUnit.SECONDS).getStatusCode().value());
        } finally {
            allowDeliveryToFinish.countDown();
            pool.shutdownNow();
        }

        assertTrue(users.findByEmailIgnoreCase(email).isEmpty());
        MagicLinkToken old = invitations.findByTokenHash(SecurityUtils.hashToken(token)).orElseThrow();
        assertTrue(old.isUsed());
        List<MagicLinkToken> active = invitations.findByIsUsedFalseAndExpiresAtAfterOrderByCreatedAtDesc(Instant.now())
                .stream().filter(invite -> email.equalsIgnoreCase(invite.getEmail())).toList();
        assertEquals(1, active.size());
        assertNotEquals(old.getTokenHash(), active.getFirst().getTokenHash());
    }

    @Test void cancellingInvitationInvalidatesItsLink() throws Exception {
        User admin = account(Role.SYSTEM_ADMIN);
        String email = UUID.randomUUID() + "@uom.lk";
        String oldToken = invitation(email, Role.STUDENT, null, null, Instant.now().plusSeconds(3600));

        ok(post("/api/v1/admin/invitations/cancel", Map.of("email", email),
                login(admin).get("accessToken").asText()));

        assertEquals(409, post("/api/v1/auth/magic-link/redeem", registration(oldToken, PASSWORD), null)
                .getStatusCode().value());
        assertTrue(users.findByEmailIgnoreCase(email).isEmpty());
    }

    @Test void registrationLoginRefreshLogoutAndEmailWorkflow() throws Exception {
        when(mail.createMimeMessage()).thenAnswer(call -> new MimeMessage((jakarta.mail.Session)null));
        User admin = account(Role.SYSTEM_ADMIN);
        Faculty faculty = faculties.saveAndFlush(new Faculty(null, "Integration " + UUID.randomUUID()));
        String email = UUID.randomUUID() + "@uom.lk";
        String adminJwt = login(admin).get("accessToken").asText();
        ok(post("/api/v1/admin/appoint-faculty-admin", Map.of("email", email, "role", "FACULTY_ADMIN", "facultyId", faculty.getId()), adminJwt));
        ArgumentCaptor<MimeMessage> message = ArgumentCaptor.forClass(MimeMessage.class); verify(mail).send(message.capture());
        String html = content(message.getValue());
        var match = Pattern.compile("/register\\?token=([a-f0-9-]+)").matcher(html);
        assertTrue(match.find(), "Email must contain registration URL"); String token = match.group(1);
        assertTrue(html.contains("48 hours"));
        MagicLinkToken persisted = invitations.findByTokenHash(SecurityUtils.hashToken(token)).orElseThrow();
        assertTrue(persisted.getExpiresAt().isAfter(Instant.now().plusSeconds(47*3600)));
        ok(post("/api/v1/auth/magic-link/redeem", registration(token, PASSWORD), null));
        User registered = users.findByEmailIgnoreCase(email).orElseThrow();
        assertNotEquals(PASSWORD, registered.getPassword()); assertTrue(passwords.matches(PASSWORD, registered.getPassword()));
        assertEquals(Role.FACULTY_ADMIN, registered.getRole()); assertEquals(faculty.getId(), registered.getFaculty().getId());
        assertTrue(registered.isActivated());
        assertEquals(409, post("/api/v1/auth/magic-link/redeem", registration(token, PASSWORD), null).getStatusCode().value());
        assertEquals(401, post("/api/v1/auth/login", Map.of("email", email, "password", "incorrect"), null).getStatusCode().value());
        JsonNode session = login(registered);
        assertTrue(session.get("refreshTokenExpiresAt").asLong() > Instant.now().getEpochSecond());
        String refresh = session.get("refreshToken").asText();
        JsonNode rotated = ok(post("/api/v1/auth/refresh", Map.of("refreshToken", refresh), null));
        assertNotEquals(refresh, rotated.get("refreshToken").asText());
        JsonNode replayed = ok(post("/api/v1/auth/refresh", Map.of("refreshToken", refresh), null));
        assertEquals(rotated.get("refreshToken").asText(), replayed.get("refreshToken").asText(),
                "A retry within the replay grace window must return the same successor token.");
        assertEquals(204, post("/api/v1/auth/logout", Map.of("refreshToken", rotated.get("refreshToken").asText()), null).getStatusCode().value());
        assertEquals(401, post("/api/v1/auth/refresh", Map.of("refreshToken", rotated.get("refreshToken").asText()), null).getStatusCode().value());
    }

    @Test void logoutWithPredecessorRevokesSuccessorAndRejectsReplay() throws Exception {
        User user = account(Role.STUDENT);
        String predecessor = login(user).get("refreshToken").asText();
        String successor = ok(post("/api/v1/auth/refresh", Map.of("refreshToken", predecessor), null))
                .get("refreshToken").asText();
        assertEquals(204, post("/api/v1/auth/logout", Map.of("refreshToken", predecessor), null).getStatusCode().value());
        for (String token : List.of(predecessor, successor)) {
            assertEquals(401, post("/api/v1/auth/refresh", Map.of("refreshToken", token), null).getStatusCode().value());
        }
    }

    @Test void olderLoginLogoutDoesNotRevokeNewerIndependentLogin() throws Exception {
        User user = account(Role.STUDENT);
        String older = login(user).get("refreshToken").asText();
        String newer = login(user).get("refreshToken").asText();
        assertEquals(204, post("/api/v1/auth/logout", Map.of("refreshToken", older), null).getStatusCode().value());
        String successor = ok(post("/api/v1/auth/refresh", Map.of("refreshToken", newer), null))
                .get("refreshToken").asText();
        assertEquals(204, post("/api/v1/auth/logout", Map.of("refreshToken", newer), null).getStatusCode().value());
        assertEquals(401, post("/api/v1/auth/refresh", Map.of("refreshToken", successor), null).getStatusCode().value());
    }

    @Test void predecessorIsRejectedAfterGraceWhileSuccessorRemainsValid() throws Exception {
        User user = account(Role.STUDENT);
        String predecessor = login(user).get("refreshToken").asText();
        String successor = ok(post("/api/v1/auth/refresh", Map.of("refreshToken", predecessor), null))
                .get("refreshToken").asText();
        jdbc.update("UPDATE refresh_tokens SET replaced_at = ? WHERE token_hash = ?",
                java.sql.Timestamp.from(Instant.now().minusSeconds(60)), SecurityUtils.hashToken(predecessor));
        assertEquals(401, post("/api/v1/auth/refresh", Map.of("refreshToken", predecessor), null).getStatusCode().value());
        ok(post("/api/v1/auth/refresh", Map.of("refreshToken", successor), null));
    }

    @Test void concurrentCancelAndRedeemHaveOnlyOneSuccessfulTransition() throws Exception {
        User admin = account(Role.SYSTEM_ADMIN);
        String email = UUID.randomUUID() + "@uom.lk";
        String token = invitation(email, Role.STUDENT, null, null, Instant.now().plusSeconds(3600));
        String jwt = login(admin).get("accessToken").asText();
        var pool = Executors.newFixedThreadPool(2);
        var ready = new CountDownLatch(2);
        var start = new CountDownLatch(1);
        try {
            var cancel = pool.submit(() -> {
                ready.countDown(); start.await();
                return post("/api/v1/admin/invitations/cancel", Map.of("email", email), jwt).getStatusCode().value();
            });
            var redeem = pool.submit(() -> {
                ready.countDown(); start.await();
                return post("/api/v1/auth/magic-link/redeem", registration(token, PASSWORD), null).getStatusCode().value();
            });
            assertTrue(ready.await(5, TimeUnit.SECONDS)); start.countDown();
            int cancelled = cancel.get(10, TimeUnit.SECONDS);
            int redeemed = redeem.get(10, TimeUnit.SECONDS);
            assertTrue((cancelled == 200 && redeemed == 409) || (cancelled == 404 && redeemed == 200));
            assertEquals(redeemed == 200, users.findByEmailIgnoreCase(email).isPresent());
            assertTrue(invitations.findByTokenHash(SecurityUtils.hashToken(token)).orElseThrow().isUsed());
        } finally { start.countDown(); pool.shutdownNow(); }
    }

    @Test void activeStudentAppointmentCanBeResentAndRedeemed() throws Exception {
        when(mail.createMimeMessage()).thenAnswer(call -> new MimeMessage((jakarta.mail.Session)null));
        Faculty faculty = faculties.saveAndFlush(new Faculty(null, "Promotion " + UUID.randomUUID()));
        Degree degree = degrees.saveAndFlush(new Degree(null, "Degree", faculty));
        Batch batch = batches.saveAndFlush(new Batch(null, "Batch", "2026", degree));
        User rep = account(Role.MAIN_REP); rep.setFaculty(faculty); rep.setBatch(batch); users.saveAndFlush(rep);
        User student = account(Role.STUDENT); student.setFaculty(faculty); student.setBatch(batch); users.saveAndFlush(student);
        String old = invitation(student.getEmail(), Role.SUB_REP, faculty, batch, Instant.now().plusSeconds(3600));
        ok(post("/api/v1/admin/invitations/resend", Map.of("email", student.getEmail()), login(rep).get("accessToken").asText()));
        ArgumentCaptor<MimeMessage> message = ArgumentCaptor.forClass(MimeMessage.class);
        verify(mail).send(message.capture());
        assertEquals(409, post("/api/v1/auth/magic-link/redeem", registration(old, PASSWORD), null).getStatusCode().value());
        ok(post("/api/v1/auth/magic-link/redeem", registration(registrationToken(message.getValue()), PASSWORD), null));
        assertEquals(Role.SUB_REP, users.findByEmailIgnoreCase(student.getEmail()).orElseThrow().getRole());
    }

    @Test void pendingInvitationsAreUniqueByNormalizedEmail() {
        String email = UUID.randomUUID() + "@uom.lk";
        MagicLinkToken first = new MagicLinkToken();
        first.setEmail(email);
        first.setTokenHash(SecurityUtils.hashToken(UUID.randomUUID().toString()));
        first.setAssignedRole(Role.STUDENT);
        first.setExpiresAt(Instant.now().plusSeconds(3600));
        invitations.saveAndFlush(first);

        MagicLinkToken duplicate = new MagicLinkToken();
        duplicate.setEmail(email.toUpperCase());
        duplicate.setTokenHash(SecurityUtils.hashToken(UUID.randomUUID().toString()));
        duplicate.setAssignedRole(Role.STUDENT);
        duplicate.setExpiresAt(Instant.now().plusSeconds(3600));
        assertThrows(DataIntegrityViolationException.class, () -> invitations.saveAndFlush(duplicate));
    }
    @Test void invalidExpiredInvitationsAndInactiveLoginAreRejected() throws Exception {
        assertEquals(409, post("/api/v1/auth/magic-link/redeem", registration("invalid", PASSWORD), null).getStatusCode().value());
        String token = invitation(UUID.randomUUID()+"@uom.lk", Role.STUDENT, null, null, Instant.now().minusSeconds(1));
        assertEquals(409, post("/api/v1/auth/magic-link/redeem", registration(token, PASSWORD), null).getStatusCode().value());
        User inactive = account(Role.STUDENT); inactive.setActivated(false); users.saveAndFlush(inactive);
        assertEquals(401, post("/api/v1/auth/login", Map.of("email", inactive.getEmail(), "password", PASSWORD), null).getStatusCode().value());
        var absent = post("/api/v1/auth/login", Map.of("email", "absent@uom.lk", "password", PASSWORD), null);
        assertEquals(401, absent.getStatusCode().value());
        assertEquals("Invalid email or password", json.readTree(absent.getBody()).get("message").asText());
    }
    @Test void existingStudentPromotionPreservesPassword() throws Exception {
        Faculty faculty = faculties.saveAndFlush(new Faculty(null, "Promotion " + UUID.randomUUID()));
        Degree degree = degrees.saveAndFlush(new Degree(null, "Degree", faculty));
        Batch batch = batches.saveAndFlush(new Batch(null, "Batch", "2026", degree));
        User student = account(Role.STUDENT); student.setFaculty(faculty); student.setDegree(degree); student.setBatch(batch); users.saveAndFlush(student);
        String hash = student.getPassword();
        String token = invitation(student.getEmail(), Role.SUB_REP, faculty, batch, Instant.now().plusSeconds(3600));
        assertEquals(401, post("/api/v1/auth/magic-link/redeem", registration(token, "different-password"), null).getStatusCode().value());
        ok(post("/api/v1/auth/magic-link/redeem", registration(token, PASSWORD), null));
        User promoted = users.findByEmailIgnoreCase(student.getEmail()).orElseThrow();
        assertEquals(hash, promoted.getPassword()); assertEquals(Role.SUB_REP, promoted.getRole());
    }
    @Test void allRolesIssueRealJwtAndBackendIndependentlyRestrictsFacultyWrites() throws Exception {
        Map<String, String> tokens = new LinkedHashMap<>();
        for (Role role : Role.values()) {
            User user = account(role); String jwt = login(user).get("accessToken").asText(); tokens.put(role.name(), jwt);
            int status = post("/api/v1/faculties", Map.of("name", "Auth " + UUID.randomUUID()), jwt).getStatusCode().value();
            assertEquals(role == Role.SYSTEM_ADMIN ? 201 : 403, status);
        }
        String fixturePath = System.getenv("IAM_TEST_FIXTURE_PATH");
        if (fixturePath != null) {
            User admin = account(Role.SYSTEM_ADMIN);
            String email = UUID.randomUUID()+"@uom.lk";
            String token = invitation(email, Role.STUDENT, null, null, Instant.now().plusSeconds(3600));
            String browserEmail = UUID.randomUUID()+"@uom.lk";
            String browserToken = invitation(browserEmail, Role.STUDENT, null, null, Instant.now().plusSeconds(3600));
            Files.writeString(Path.of(fixturePath), json.writeValueAsString(Map.of(
                    "secret", KEY, "tokens", tokens, "email", admin.getEmail(), "password", PASSWORD,
                    "invitation", token, "invitedEmail", email, "browserInvitation", browserToken, "browserEmail", browserEmail)));
            if ("true".equals(System.getenv("IAM_NEXT_INTEGRATION"))) {
                ProcessBuilder builder = new ProcessBuilder("node", "tests/live-auth.integration.mjs");
                builder.directory(Path.of("../frontend").toFile()); builder.redirectErrorStream(true);
                builder.environment().put("IAM_TEST_FIXTURE_PATH", fixturePath);
                builder.environment().put("BACKEND_URL", "http://localhost:" + port);
                Process process = builder.start();
                boolean completed = process.waitFor(120, java.util.concurrent.TimeUnit.SECONDS);
                if (!completed) process.destroyForcibly();
                assertTrue(completed, "Next.js integration timed out");
                System.out.print(new String(process.getInputStream().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8));
                assertEquals(0, process.exitValue(), "Next.js must accept actual Spring Boot authentication responses");
            }
        }
    }
}
