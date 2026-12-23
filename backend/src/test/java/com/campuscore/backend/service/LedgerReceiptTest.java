package com.campuscore.backend.service;

import com.campuscore.backend.dto.LedgerEntryRequestDto;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.LedgerEntry;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.LedgerScope;
import com.campuscore.backend.enums.LedgerTransactionType;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.exception.ResourceNotFoundException;
import com.campuscore.backend.repository.BatchRepository;
import com.campuscore.backend.repository.FacultyRepository;
import com.campuscore.backend.repository.LedgerEntryRepository;
import com.campuscore.backend.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.io.ByteArrayInputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class LedgerReceiptTest {
    private final LedgerEntryRepository entries = mock(LedgerEntryRepository.class);
    private final UserRepository users = mock(UserRepository.class);
    private final FacultyRepository faculties = mock(FacultyRepository.class);
    private final BatchRepository batches = mock(BatchRepository.class);
    private final StorageService storage = mock(StorageService.class);
    private final LedgerService service = new LedgerService(entries, users, faculties, batches, storage);
    private final Faculty faculty = new Faculty(UUID.randomUUID(), "Faculty");
    private final Batch batch = new Batch(UUID.randomUUID(), "Batch", "2026", new Degree(UUID.randomUUID(), "Degree", faculty));
    private final String email = "actor@example.com";
    private User user;

    @BeforeEach void setup() {
        user = new User(); user.setId(UUID.randomUUID()); user.setFirstName("A"); user.setLastName("B");
        user.setRole(Role.MAIN_REP); user.setFaculty(faculty); user.setBatch(batch);
        when(users.findWithOrganizationByEmailIgnoreCase(email)).thenReturn(Optional.of(user));
        TransactionSynchronizationManager.initSynchronization();
        TransactionSynchronizationManager.setActualTransactionActive(true);
    }

    @AfterEach void cleanup() {
        TransactionSynchronizationManager.clearSynchronization();
        TransactionSynchronizationManager.setActualTransactionActive(false);
    }

    private LedgerEntryRequestDto request() {
        return new LedgerEntryRequestDto(LedgerScope.BATCH, faculty.getId(), batch.getId(),
                LedgerTransactionType.INCOME, BigDecimal.TEN, "Fees", "Payment", LocalDate.now());
    }

    private MockMultipartFile receipt() {
        return new MockMultipartFile("receipt", "ignored.pdf", "application/pdf", "%PDF-1.7".getBytes());
    }

    @Test void uploadRegistersCleanupForRollbackAndKeepsFileOnCommit() throws Exception {
        when(batches.findById(batch.getId())).thenReturn(Optional.of(batch));
        when(storage.store(any(), eq("application/pdf"))).thenReturn("internal-key");
        when(entries.save(any(LedgerEntry.class))).thenAnswer(call -> call.getArgument(0));
        assertTrue(service.createEntryWithReceipt(request(), receipt(), email).hasReceipt());
        verify(entries).save(argThat(entry -> entry.getCreatedBy() == user && "internal-key".equals(entry.getReceiptStorageKey())));
        var callback = TransactionSynchronizationManager.getSynchronizations().get(0);
        callback.afterCompletion(TransactionSynchronization.STATUS_COMMITTED);
        verify(storage, never()).delete(anyString());
        callback.afterCompletion(TransactionSynchronization.STATUS_ROLLED_BACK);
        verify(storage).delete("internal-key");
    }

    @Test void failedPersistenceRollsBackStoredFile() throws Exception {
        when(batches.findById(batch.getId())).thenReturn(Optional.of(batch));
        when(storage.store(any(), anyString())).thenReturn("internal-key");
        when(entries.save(any())).thenThrow(new IllegalStateException("database failed"));
        assertThrows(IllegalStateException.class, () -> service.createEntryWithReceipt(request(), receipt(), email));
        TransactionSynchronizationManager.getSynchronizations().forEach(s -> s.afterCompletion(TransactionSynchronization.STATUS_ROLLED_BACK));
        verify(storage).delete("internal-key");
    }

    @Test void authorizedReadChecksScopeAndMissingReceipt() throws Exception {
        when(batches.findById(batch.getId())).thenReturn(Optional.of(batch));
        UUID id = UUID.randomUUID();
        LedgerEntry entry = new LedgerEntry(LedgerScope.BATCH, faculty, batch, LedgerTransactionType.INCOME,
                BigDecimal.ONE, "Fees", "Payment", LocalDate.now(), "internal-key", user, null);
        when(entries.findReceiptByIdAndScopeAndFaculty_IdAndBatch_Id(id, LedgerScope.BATCH, faculty.getId(), batch.getId()))
                .thenReturn(Optional.of(entry));
        when(storage.read("internal-key")).thenReturn(new ByteArrayInputStream(new byte[] {1, 2}));
        try (var input = service.readReceipt(id, LedgerScope.BATCH, faculty.getId(), batch.getId(), email)) {
            assertArrayEquals(new byte[] {1, 2}, input.readAllBytes());
        }
        when(storage.read("internal-key")).thenThrow(new FileNotFoundException());
        assertThrows(ResourceNotFoundException.class, () -> service.readReceipt(id, LedgerScope.BATCH, faculty.getId(), batch.getId(), email));
        doThrow(new IOException()).when(storage).read("internal-key");
        assertThrows(IllegalStateException.class, () -> service.readReceipt(id, LedgerScope.BATCH, faculty.getId(), batch.getId(), email));
    }

    @Test void forbiddenAccessNeverReadsStorage() {
        assertThrows(AccessDeniedException.class, () -> service.readReceipt(UUID.randomUUID(), LedgerScope.BATCH,
                faculty.getId(), UUID.randomUUID(), email));
        for (Role role : new Role[] {Role.STUDENT, Role.SYSTEM_ADMIN}) {
            user.setRole(role);
            assertThrows(AccessDeniedException.class, () -> service.readReceipt(UUID.randomUUID(), LedgerScope.BATCH,
                    faculty.getId(), batch.getId(), email));
        }
        verifyNoInteractions(storage, entries);
    }

    @Test void rejectsEmptyAndInvalidUploadsBeforeSaving() throws Exception {
        assertThrows(IllegalArgumentException.class, () -> service.createEntryWithReceipt(request(),
                new MockMultipartFile("receipt", new byte[0]), email));
        when(batches.findById(batch.getId())).thenReturn(Optional.of(batch));
        when(storage.store(any(), anyString())).thenThrow(new IllegalArgumentException("Invalid file"));
        assertThrows(IllegalArgumentException.class, () -> service.createEntryWithReceipt(request(), receipt(), email));
        verify(entries, never()).save(any());
    }
}
