package com.campuscore.backend.controller;

import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.LedgerEntry;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.LedgerScope;
import com.campuscore.backend.enums.LedgerTransactionType;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.exception.GlobalExceptionHandler;
import com.campuscore.backend.repository.BatchRepository;
import com.campuscore.backend.repository.FacultyRepository;
import com.campuscore.backend.repository.LedgerEntryRepository;
import com.campuscore.backend.repository.UserRepository;
import com.campuscore.backend.service.LedgerService;
import com.campuscore.backend.service.LocalStorageService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.MediaType;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class LedgerControllerTest {
    private final LedgerEntryRepository entries = mock(LedgerEntryRepository.class);
    private final UserRepository users = mock(UserRepository.class);
    private final FacultyRepository faculties = mock(FacultyRepository.class);
    private final BatchRepository batches = mock(BatchRepository.class);
    private final Faculty faculty = new Faculty(UUID.randomUUID(), "Faculty");
    private final Batch batch = new Batch(UUID.randomUUID(), "Batch", "2026", new Degree(UUID.randomUUID(), "Degree", faculty));
    private final String email = "actor@example.com";
    @TempDir Path receiptDirectory;
    private MockMvc mvc;

    @BeforeEach
    void setup() {
        mvc = MockMvcBuilders.standaloneSetup(new LedgerController(new LedgerService(entries, users, faculties, batches, new LocalStorageService(receiptDirectory.toString(), 8))))
                .setControllerAdvice(new GlobalExceptionHandler()).build();
    }

    @Test
    void storageLimitReturns413AndRemovesPartialUpload() throws Exception {
        actor(Role.FACULTY_ADMIN);
        when(batches.findById(batch.getId())).thenReturn(Optional.of(batch));
        // A valid PDF signature and a payload far below the servlet limit reach local storage.
        var entry = new MockMultipartFile("entry", "entry.json", "application/json",
                body("10.00").getBytes(StandardCharsets.UTF_8));
        var receipt = new MockMultipartFile("receipt", "receipt.pdf", "application/pdf",
                "%PDF-1.7\n".getBytes(StandardCharsets.US_ASCII));

        TransactionSynchronizationManager.setActualTransactionActive(true);
        TransactionSynchronizationManager.initSynchronization();
        try {
            mvc.perform(multipart("/api/v1/ledger").file(entry).file(receipt).principal(() -> email))
                    .andExpect(status().isPayloadTooLarge())
                    .andExpect(jsonPath("$.message").value("Receipt exceeds the 10 MiB file size limit."));
        } finally {
            TransactionSynchronizationManager.clearSynchronization();
            TransactionSynchronizationManager.setActualTransactionActive(false);
        }

        verifyNoInteractions(entries);
        try (var files = Files.list(receiptDirectory)) {
            assertEquals(0, files.count());
        }
    }

    @Test
    void missingAndBlankPrincipalsReturn401BeforeAccessingRepositories() throws Exception {
        mvc.perform(post("/api/v1/ledger").contentType(MediaType.APPLICATION_JSON).content(body("10.00")))
                .andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/ledger").principal(() -> " ")
                        .contentType(MediaType.APPLICATION_JSON).content(body("10.00")))
                .andExpect(status().isUnauthorized());
        verifyNoInteractions(users, entries, faculties, batches);
    }

    private User actor(Role role) {
        User actor = new User();
        actor.setId(UUID.randomUUID());
        actor.setFirstName("Test");
        actor.setLastName("User");
        actor.setRole(role);
        actor.setFaculty(faculty);
        actor.setBatch(batch);
        when(users.findWithOrganizationByEmailIgnoreCase(email)).thenReturn(Optional.of(actor));
        return actor;
    }

    private String body(String amount) {
        return "{\"scope\":\"BATCH\",\"facultyId\":\"" + faculty.getId() + "\",\"batchId\":\"" + batch.getId()
                + "\",\"type\":\"INCOME\",\"amount\":" + amount
                + ",\"category\":\"Fees\",\"description\":\"Payment\",\"transactionDate\":\"2026-11-21\"}";
    }

    @Test
    void listingAndSummaryDelegateScopedFilters() throws Exception {
        actor(Role.MAIN_REP);
        when(batches.findById(batch.getId())).thenReturn(Optional.of(batch));
        when(entries.findBatchEntries(eq(faculty.getId()), eq(batch.getId()), eq(LedgerTransactionType.INCOME),
                eq("Fees"), eq(LocalDate.of(2026, 1, 1)), eq(LocalDate.of(2026, 12, 31)), any()))
                .thenReturn(new PageImpl<>(List.of(), PageRequest.of(0, 20), 0));
        when(entries.sumBatchEntriesByType(faculty.getId(), batch.getId(), LedgerTransactionType.INCOME)).thenReturn(new BigDecimal("12.50"));
        when(entries.sumBatchEntriesByType(faculty.getId(), batch.getId(), LedgerTransactionType.EXPENSE)).thenReturn(new BigDecimal("2.00"));
        mvc.perform(get("/api/v1/ledger").principal(() -> email).param("scope", "BATCH")
                .param("facultyId", faculty.getId().toString()).param("batchId", batch.getId().toString())
                .param("type", "INCOME").param("category", "Fees").param("startDate", "2026-01-01")
                .param("endDate", "2026-12-31")).andExpect(status().isOk()).andExpect(jsonPath("$.content").isArray());
        mvc.perform(get("/api/v1/ledger/summary").principal(() -> email).param("scope", "BATCH")
                .param("facultyId", faculty.getId().toString()).param("batchId", batch.getId().toString()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.netBalance").value("10.50"));
    }

    @Test
    void createAndReverseReturnCreatedWithoutStorageKeys() throws Exception {
        User user = actor(Role.FACULTY_ADMIN);
        when(batches.findById(batch.getId())).thenReturn(Optional.of(batch));
        when(entries.save(any(LedgerEntry.class))).thenAnswer(call -> call.getArgument(0));
        mvc.perform(post("/api/v1/ledger").principal(() -> email).contentType(MediaType.APPLICATION_JSON).content(body("10.00")))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.creatorId").value(user.getId().toString()))
                .andExpect(jsonPath("$.hasReceipt").value(false)).andExpect(jsonPath("$.receiptStorageKey").doesNotExist());
        LedgerEntry original = new LedgerEntry(LedgerScope.BATCH, faculty, batch, LedgerTransactionType.INCOME,
                BigDecimal.TEN, "Fees", "Payment", LocalDate.now(), "private-key", user, null);
        UUID id = UUID.randomUUID();
        ReflectionTestUtils.setField(original, "id", id);
        when(entries.findByIdAndScopeAndFaculty_IdAndBatch_Id(id, LedgerScope.BATCH, faculty.getId(), batch.getId()))
                .thenReturn(Optional.of(original));
        mvc.perform(post("/api/v1/ledger/{entryId}/reverse", id).principal(() -> email)
                .param("scope", "BATCH").param("facultyId", faculty.getId().toString()).param("batchId", batch.getId().toString())
                .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"Correction\"}"))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.type").value("EXPENSE"))
                .andExpect(jsonPath("$.reversesEntryId").value(id.toString())).andExpect(jsonPath("$.receiptStorageKey").doesNotExist());
    }

    @Test
    void invalidRequestBodiesAndParametersReturnBadRequest() throws Exception {
        mvc.perform(post("/api/v1/ledger").principal(() -> email).contentType(MediaType.APPLICATION_JSON).content(body("0")))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/api/v1/ledger/{entryId}/reverse", UUID.randomUUID()).principal(() -> email)
                .param("scope", "BATCH").param("facultyId", faculty.getId().toString()).param("batchId", batch.getId().toString())
                .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"" + "x".repeat(1001) + "\"}"))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/v1/ledger").principal(() -> email)).andExpect(status().isBadRequest());
        mvc.perform(get("/api/v1/ledger").principal(() -> email).param("scope", "WRONG")
                .param("facultyId", faculty.getId().toString())).andExpect(status().isBadRequest());
        mvc.perform(get("/api/v1/ledger").principal(() -> email).param("scope", "FACULTY")
                .param("facultyId", faculty.getId().toString()).param("size", "101")).andExpect(status().isBadRequest());
        verifyNoInteractions(entries);
    }

    @Test
    void deniedRolesAndCrossScopeCannotReachLedgerQueries() throws Exception {
        for (Role role : List.of(Role.SYSTEM_ADMIN, Role.MAIN_REP)) {
            actor(role);
            UUID requestedBatch = role == Role.MAIN_REP ? UUID.randomUUID() : batch.getId();
            mvc.perform(get("/api/v1/ledger").principal(() -> email).param("scope", "BATCH")
                    .param("facultyId", faculty.getId().toString()).param("batchId", requestedBatch.toString()))
                    .andExpect(status().isForbidden());
            mvc.perform(post("/api/v1/ledger").principal(() -> email).contentType(MediaType.APPLICATION_JSON)
                    .content(body("10.00").replace(batch.getId().toString(), requestedBatch.toString())))
                    .andExpect(status().isForbidden());
        }
        verifyNoInteractions(entries);
    }

    @Test
    void studentCanReadAssignedBatchSummaryButCannotReadOtherScopesOrWrite() throws Exception {
        actor(Role.STUDENT);
        when(entries.sumBatchEntriesByType(faculty.getId(), batch.getId(), LedgerTransactionType.INCOME))
                .thenReturn(new BigDecimal("50.00"));
        when(entries.sumBatchEntriesByType(faculty.getId(), batch.getId(), LedgerTransactionType.EXPENSE))
                .thenReturn(new BigDecimal("12.50"));

        mvc.perform(get("/api/v1/ledger/summary").principal(() -> email).param("scope", "BATCH")
                        .param("facultyId", faculty.getId().toString()).param("batchId", batch.getId().toString()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.netBalance").value("37.50"));
        mvc.perform(get("/api/v1/ledger/summary").principal(() -> email).param("scope", "BATCH")
                        .param("facultyId", faculty.getId().toString()).param("batchId", UUID.randomUUID().toString()))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/ledger/summary").principal(() -> email).param("scope", "FACULTY")
                        .param("facultyId", faculty.getId().toString()))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/ledger").principal(() -> email).contentType(MediaType.APPLICATION_JSON)
                        .content(body("10.00")))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/ledger/{entryId}/reverse", UUID.randomUUID()).principal(() -> email)
                        .param("scope", "BATCH").param("facultyId", faculty.getId().toString())
                        .param("batchId", batch.getId().toString()).contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/ledger/{entryId}/receipt", UUID.randomUUID()).principal(() -> email)
                        .param("scope", "BATCH").param("facultyId", faculty.getId().toString())
                        .param("batchId", batch.getId().toString()))
                .andExpect(status().isForbidden());
        verify(entries, never()).save(any());
        verify(entries, never()).findReceiptByIdAndScopeAndFaculty_IdAndBatch_Id(any(), any(), any(), any());
    }

    @Test
    void studentCategoryFilterCannotRevealHiddenCategoriesThroughPageCounts() throws Exception {
        actor(Role.STUDENT);
        when(entries.findBatchEntries(eq(faculty.getId()), eq(batch.getId()), isNull(), isNull(),
                isNull(), isNull(), any())).thenReturn(new PageImpl<>(List.of(), PageRequest.of(0, 20), 0));

        mvc.perform(get("/api/v1/ledger").principal(() -> email).param("scope", "BATCH")
                        .param("facultyId", faculty.getId().toString()).param("batchId", batch.getId().toString())
                        .param("category", "Private category probe").param("page", "0").param("size", "1"))
                .andExpect(status().isOk());

        verify(entries).findBatchEntries(eq(faculty.getId()), eq(batch.getId()), isNull(), isNull(),
                isNull(), isNull(), any());
    }

    @Test
    void missingOriginalReturnsNotFound() throws Exception {
        actor(Role.FACULTY_ADMIN);
        when(faculties.existsById(faculty.getId())).thenReturn(true);
        mvc.perform(post("/api/v1/ledger/{entryId}/reverse", UUID.randomUUID()).principal(() -> email)
                .param("scope", "FACULTY").param("facultyId", faculty.getId().toString()))
                .andExpect(status().isNotFound());
        verify(entries, never()).save(any());
    }
}
