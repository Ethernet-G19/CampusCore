package com.campuscore.backend.integration;

import com.campuscore.backend.BackendApplication;
import com.campuscore.backend.dto.LedgerEntryRequestDto;
import com.campuscore.backend.dto.LedgerReversalRequestDto;
import com.campuscore.backend.enums.LedgerScope;
import com.campuscore.backend.enums.LedgerTransactionType;
import com.campuscore.backend.exception.DuplicateResourceException;
import com.campuscore.backend.service.LedgerService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.security.SecureRandom;
import java.sql.DriverManager;
import java.time.LocalDate;
import java.util.Base64;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;

/** Opt-in: a dedicated loopback *_test database only; a new isolated schema is retained. */
@EnabledIfEnvironmentVariable(named = "LEDGER_POSTGRES_TESTS", matches = "true")
@SpringBootTest(classes = BackendApplication.class, properties = {
        "spring.jpa.hibernate.ddl-auto=validate", "spring.flyway.clean-disabled=true",
        "spring.flyway.validate-on-migrate=true", "spring.flyway.baseline-on-migrate=false",
        "spring.flyway.target=7", "spring.flyway.create-schemas=false"})
class LedgerPostgresIntegrationTest {
    private static final String SCHEMA = "ledger_test_" + UUID.randomUUID().toString().replace("-", "");
    @DynamicPropertySource
    static void database(DynamicPropertyRegistry properties) throws Exception {
        String url = required("LEDGER_TEST_DB_URL");
        String username = required("LEDGER_TEST_DB_USERNAME");
        String password = System.getenv("LEDGER_TEST_DB_PASSWORD");
        if (password == null) throw new IllegalStateException("LEDGER_TEST_DB_PASSWORD must be set explicitly.");
        NoticePostgresIntegrationTest.requireLocalTestDatabase(url);
        try (var connection = DriverManager.getConnection(url, username, password); var statement = connection.createStatement()) {
            statement.execute("CREATE SCHEMA " + SCHEMA);
        }
        System.out.println("Ledger PostgreSQL test schema retained: " + SCHEMA);
        properties.add("spring.datasource.url", () -> url + "?currentSchema=" + SCHEMA);
        properties.add("spring.datasource.username", () -> username);
        properties.add("spring.datasource.password", () -> password);
        properties.add("spring.flyway.default-schema", () -> SCHEMA);
        properties.add("spring.flyway.schemas", () -> SCHEMA);
        properties.add("spring.jpa.properties.hibernate.default_schema", () -> SCHEMA);
        byte[] secret = new byte[64]; new SecureRandom().nextBytes(secret);
        String jwt = Base64.getEncoder().encodeToString(secret);
        properties.add("application.security.jwt.secret-key", () -> jwt);
    }
    private static String required(String key) {
        String value = System.getenv(key);
        if (value == null || value.isBlank()) throw new IllegalStateException(key + " must be set explicitly.");
        return value;
    }

    @Autowired JdbcTemplate jdbc;
    @Autowired LedgerService ledger;
    @jakarta.persistence.PersistenceContext jakarta.persistence.EntityManager entityManager;
    UUID faculty, otherFaculty, degree, batch, otherBatch, admin, rep, student;
    String adminEmail, repEmail, studentEmail;

    @BeforeEach
    void seed() {
        faculty = UUID.randomUUID(); otherFaculty = UUID.randomUUID(); degree = UUID.randomUUID();
        batch = UUID.randomUUID(); otherBatch = UUID.randomUUID();
        admin = UUID.randomUUID(); rep = UUID.randomUUID(); student = UUID.randomUUID();
        adminEmail = admin + "@test.invalid"; repEmail = rep + "@test.invalid"; studentEmail = student + "@test.invalid";
        jdbc.update("INSERT INTO faculties(id,name) VALUES (?,?), (?,?)", faculty, "F-" + faculty, otherFaculty, "F-" + otherFaculty);
        jdbc.update("INSERT INTO degrees(id,name,faculty_id) VALUES (?,?,?)", degree, "Degree", faculty);
        jdbc.update("INSERT INTO batches(id,name,year,degree_id) VALUES (?,?,?,?), (?,?,?,?)", batch, "Batch A", "2026", degree, otherBatch, "Batch B", "2026", degree);
        insertUser(admin, adminEmail, "FACULTY_ADMIN", null);
        insertUser(rep, repEmail, "MAIN_REP", batch);
        insertUser(student, studentEmail, "STUDENT", batch);
    }
    private void insertUser(UUID id, String email, String role, UUID batchId) {
        jdbc.update("INSERT INTO users(id,email,first_name,last_name,role,is_activated,faculty_id,batch_id,created_at,updated_at) VALUES (?,?,?,?,?,true,?,?,now(),now())",
                id, email, "Test", "Actor", role, faculty, batchId);
    }
    private LedgerEntryRequestDto request(UUID targetBatch, LedgerTransactionType type, String amount) {
        return new LedgerEntryRequestDto(LedgerScope.BATCH, faculty, targetBatch, type, new BigDecimal(amount), "Fees", "Test entry", LocalDate.of(2026, 11, 24));
    }

    @Test @Transactional
    void flywayAndHibernateValidatePersistenceBalancesAndIsolation() {
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE version = '7' AND success", Integer.class));
        var first = ledger.createEntry(request(batch, LedgerTransactionType.INCOME, "20.10"), adminEmail);
        ledger.createEntry(request(batch, LedgerTransactionType.EXPENSE, "3.07"), repEmail);
        ledger.createEntry(request(otherBatch, LedgerTransactionType.INCOME, "99.00"), adminEmail);
        var summary = ledger.getSummary(LedgerScope.BATCH, faculty, batch, repEmail);
        assertEquals(0, new BigDecimal("17.03").compareTo(new BigDecimal(summary.netBalance())));
        assertEquals(0, new BigDecimal("20.10").compareTo(jdbc.queryForObject("SELECT amount FROM ledger_entries WHERE id = ?", BigDecimal.class, first.id())));
        assertEquals(2, ledger.listEntries(LedgerScope.BATCH, faculty, batch, null, null, null, null,
                org.springframework.data.domain.PageRequest.of(0, 10), repEmail).getTotalElements());
        assertThrows(AccessDeniedException.class, () -> ledger.getSummary(LedgerScope.BATCH, faculty, otherBatch, repEmail));
        assertThrows(AccessDeniedException.class, () -> ledger.createEntry(request(otherBatch, LedgerTransactionType.INCOME, "1.00"), repEmail));
        var studentSummary = ledger.getSummary(LedgerScope.BATCH, faculty, batch, studentEmail);
        assertEquals("17.03", studentSummary.netBalance());
        var studentEntries = ledger.listEntries(LedgerScope.BATCH, faculty, batch, null, null, null, null,
                org.springframework.data.domain.PageRequest.of(0, 10), studentEmail);
        assertEquals(2, studentEntries.getTotalElements());
        assertEquals("Batch transaction", studentEntries.getContent().get(0).category());
        assertEquals("Transaction recorded for this batch.", studentEntries.getContent().get(0).description());
        assertNull(studentEntries.getContent().get(0).creatorId());
        assertNull(studentEntries.getContent().get(0).creatorName());
        assertFalse(studentEntries.getContent().get(0).hasReceipt());
        var studentCategoryProbe = ledger.listEntries(LedgerScope.BATCH, faculty, batch, null, "Private category probe",
                null, null, org.springframework.data.domain.PageRequest.of(0, 10), studentEmail);
        assertEquals(2, studentCategoryProbe.getTotalElements(),
                "Student category filters must not expose hidden category counts");
        assertThrows(AccessDeniedException.class, () -> ledger.getSummary(LedgerScope.BATCH, faculty, otherBatch, studentEmail));
        assertThrows(AccessDeniedException.class, () -> ledger.getSummary(LedgerScope.FACULTY, faculty, null, studentEmail));
        assertThrows(AccessDeniedException.class, () -> ledger.createEntry(request(batch, LedgerTransactionType.INCOME, "1.00"), studentEmail));
        assertThrows(AccessDeniedException.class, () -> ledger.reverseEntry(first.id(), LedgerScope.BATCH, faculty, batch,
                new LedgerReversalRequestDto(null), studentEmail));
    }

    @Test @Transactional
    void databaseRejectsInvalidScopeAndSelfReversal() {
        UUID id = UUID.randomUUID();
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update("INSERT INTO ledger_entries(id,scope,faculty_id,batch_id,type,amount,category,description,transaction_date,created_by,created_at,reverses_entry_id) VALUES (?,?,?,?,?,?,?,?,?,?,now(),?)",
                id, "BATCH", faculty, null, "INCOME", new BigDecimal("1.00"), "Fees", "Test", LocalDate.now(), admin, id));
    }

    @Test @Transactional
    void databaseUniquenessRejectsDuplicateReversalEvenOutsideService() {
        UUID originalId = ledger.createEntry(request(batch, LedgerTransactionType.INCOME, "2.00"), adminEmail).id();
        ledger.reverseEntry(originalId, LedgerScope.BATCH, faculty, batch, new LedgerReversalRequestDto(null), adminEmail);
        entityManager.flush();
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update("INSERT INTO ledger_entries(id,scope,faculty_id,batch_id,type,amount,category,description,transaction_date,created_by,created_at,reverses_entry_id) VALUES (?,?,?,?,?,?,?,?,?,?,now(),?)",
                UUID.randomUUID(), "BATCH", faculty, batch, "EXPENSE", new BigDecimal("2.00"), "Fees", "Duplicate", LocalDate.now(), admin, originalId));
    }

    @Test @Transactional
    void databaseRejectsSelfReversalWithOtherwiseValidData() {
        UUID id = UUID.randomUUID();
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update("INSERT INTO ledger_entries(id,scope,faculty_id,batch_id,type,amount,category,description,transaction_date,created_by,created_at,reverses_entry_id) VALUES (?,?,?,?,?,?,?,?,?,?,now(),?)",
                id, "BATCH", faculty, batch, "INCOME", new BigDecimal("1.00"), "Fees", "Test", LocalDate.now(), admin, id));
    }
    @Test
    void concurrentReversalAllowsOnlyOneCommit() throws Exception {
        UUID entryId = ledger.createEntry(request(batch, LedgerTransactionType.INCOME, "10.00"), adminEmail).id();
        CountDownLatch start = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var tasks = java.util.stream.IntStream.range(0, 2).mapToObj(i -> pool.submit(() -> {
                if (!start.await(10, TimeUnit.SECONDS)) throw new IllegalStateException("Timed out waiting for test start");
                try { ledger.reverseEntry(entryId, LedgerScope.BATCH, faculty, batch, new LedgerReversalRequestDto("correction"), adminEmail); return true; }
                catch (DuplicateResourceException ex) { return false; }
            })).toList();
            start.countDown();
            int committed = 0;
            for (var task : tasks) if (task.get(20, TimeUnit.SECONDS)) committed++;
            assertEquals(1, committed);
        }
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM ledger_entries WHERE reverses_entry_id = ?", Integer.class, entryId));
        assertEquals(0, BigDecimal.ZERO.compareTo(new BigDecimal(ledger.getSummary(LedgerScope.BATCH, faculty, batch, adminEmail).netBalance())));
    }
}
