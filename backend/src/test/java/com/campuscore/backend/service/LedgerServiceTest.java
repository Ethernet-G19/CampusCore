package com.campuscore.backend.service;

import com.campuscore.backend.dto.LedgerEntryRequestDto;
import com.campuscore.backend.dto.LedgerSummaryResponseDto;
import com.campuscore.backend.dto.LedgerReversalRequestDto;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.LedgerEntry;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.LedgerScope;
import com.campuscore.backend.enums.LedgerTransactionType;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.exception.InvalidOperationException;
import com.campuscore.backend.exception.DuplicateResourceException;
import com.campuscore.backend.repository.BatchRepository;
import com.campuscore.backend.repository.FacultyRepository;
import com.campuscore.backend.repository.LedgerEntryRepository;
import com.campuscore.backend.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class LedgerServiceTest {
    @Mock StorageService storage;
    @Mock LedgerEntryRepository entries;
    @Mock UserRepository users;
    @Mock FacultyRepository faculties;
    @Mock BatchRepository batches;
    @InjectMocks LedgerService service;

    private final Faculty faculty = new Faculty(UUID.randomUUID(), "Faculty");
    private final Batch batch = new Batch(UUID.randomUUID(), "Batch", "2026",
            new Degree(UUID.randomUUID(), "Degree", faculty));
    private final String email = "actor@example.com";

    private User actor(Role role) {
        User user = new User();
        user.setId(UUID.randomUUID());
        user.setFirstName("Test");
        user.setLastName("User");
        user.setRole(role);
        user.setFaculty(faculty);
        user.setBatch(batch);
        when(users.findWithOrganizationByEmailIgnoreCase(email)).thenReturn(Optional.of(user));
        return user;
    }

    private LedgerEntry originalEntry(LedgerScope scope, LedgerTransactionType type, User creator) {
        LedgerEntry original = new LedgerEntry(scope, faculty, scope == LedgerScope.BATCH ? batch : null,
                type, new BigDecimal("23.40"), "Fees", "Original", LocalDate.of(2026, 1, 1), "receipt", creator, null);
        ReflectionTestUtils.setField(original, "id", UUID.randomUUID());
        return original;
    }

    @Test
    void authorizedReversalsPreserveScopeAmountAndCreatorAndCancelBalance() {
        User creator = actor(Role.FACULTY_ADMIN);
        when(faculties.existsById(faculty.getId())).thenReturn(true);
        when(entries.save(any(LedgerEntry.class))).thenAnswer(call -> call.getArgument(0));
        for (LedgerTransactionType type : LedgerTransactionType.values()) {
            LedgerEntry original = originalEntry(LedgerScope.FACULTY, type, creator);
            when(entries.findByIdAndScopeAndFaculty_IdAndBatchIsNull(original.getId(), LedgerScope.FACULTY, faculty.getId()))
                    .thenReturn(Optional.of(original));
            var result = service.reverseEntry(original.getId(), LedgerScope.FACULTY, faculty.getId(), null,
                    new LedgerReversalRequestDto("  correction  "), email);
            assertEquals(type == LedgerTransactionType.INCOME ? LedgerTransactionType.EXPENSE : LedgerTransactionType.INCOME,
                    result.type());
            assertEquals(original.getAmount(), new BigDecimal(result.amount()));
            assertEquals(original.getId(), result.reversesEntryId());
            assertEquals("23.40", result.amount());
            assertEquals(creator.getId(), result.creatorId());
            assertEquals("Reversal of entry " + original.getId() + ": correction", result.description());
            assertFalse(result.hasReceipt());
            BigDecimal signedOriginal = type == LedgerTransactionType.INCOME ? original.getAmount() : original.getAmount().negate();
            BigDecimal reversalAmount = new BigDecimal(result.amount());
            BigDecimal signedReversal = result.type() == LedgerTransactionType.INCOME ? reversalAmount : reversalAmount.negate();
            assertEquals(0, signedOriginal.add(signedReversal).compareTo(BigDecimal.ZERO));
            verify(entries).save(argThat(entry -> entry.getReversesEntry() == original && entry.getFaculty() == faculty
                    && entry.getBatch() == null && entry.getScope() == LedgerScope.FACULTY));
        }
    }

    @Test
    void representativesCanReverseTheirOwnBatch() {
        when(batches.findById(batch.getId())).thenReturn(Optional.of(batch));
        when(entries.save(any(LedgerEntry.class))).thenAnswer(call -> call.getArgument(0));
        for (Role role : List.of(Role.MAIN_REP, Role.SUB_REP)) {
            User user = actor(role);
            LedgerEntry original = originalEntry(LedgerScope.BATCH, LedgerTransactionType.EXPENSE, user);
            when(entries.findByIdAndScopeAndFaculty_IdAndBatch_Id(original.getId(), LedgerScope.BATCH, faculty.getId(), batch.getId()))
                    .thenReturn(Optional.of(original));
            var result = service.reverseEntry(original.getId(), LedgerScope.BATCH, faculty.getId(), batch.getId(),
                    new LedgerReversalRequestDto(null), email);
            assertEquals(batch.getId(), result.batchId());
            assertEquals(LedgerTransactionType.INCOME, result.type());
            verify(entries).save(argThat(entry -> entry.getReversesEntry() == original && entry.getBatch() == batch));
        }
    }

    @Test
    void reversalDeniesUnauthorizedRolesAndOrganizations() {
        for (Role role : List.of(Role.STUDENT, Role.SYSTEM_ADMIN, Role.MAIN_REP, Role.SUB_REP, Role.FACULTY_ADMIN)) {
            actor(role);
            UUID targetFaculty = role == Role.FACULTY_ADMIN ? UUID.randomUUID() : faculty.getId();
            UUID targetBatch = role == Role.MAIN_REP || role == Role.SUB_REP ? UUID.randomUUID() : batch.getId();
            assertThrows(AccessDeniedException.class, () -> service.reverseEntry(UUID.randomUUID(), LedgerScope.BATCH,
                    targetFaculty, targetBatch, new LedgerReversalRequestDto(null), email));
        }
        verifyNoInteractions(entries);
    }

    @Test
    void duplicateAndReversalOfReversalAreRejected() {
        User user = actor(Role.FACULTY_ADMIN);
        when(faculties.existsById(faculty.getId())).thenReturn(true);
        LedgerEntry original = originalEntry(LedgerScope.FACULTY, LedgerTransactionType.INCOME, user);
        LedgerEntry reversal = new LedgerEntry(LedgerScope.FACULTY, faculty, null, LedgerTransactionType.EXPENSE,
                original.getAmount(), "Fees", "Reversal", LocalDate.now(), null, user, original);
        UUID reversalId = UUID.randomUUID();
        when(entries.findByIdAndScopeAndFaculty_IdAndBatchIsNull(original.getId(), LedgerScope.FACULTY, faculty.getId()))
                .thenReturn(Optional.of(original));
        when(entries.findByReversesEntry_IdAndScopeAndFaculty_IdAndBatchIsNull(original.getId(), LedgerScope.FACULTY, faculty.getId()))
                .thenReturn(Optional.of(reversal));
        when(entries.findByIdAndScopeAndFaculty_IdAndBatchIsNull(reversalId, LedgerScope.FACULTY, faculty.getId()))
                .thenReturn(Optional.of(reversal));
        assertThrows(DuplicateResourceException.class, () -> service.reverseEntry(original.getId(), LedgerScope.FACULTY,
                faculty.getId(), null, new LedgerReversalRequestDto(null), email));
        assertThrows(InvalidOperationException.class, () -> service.reverseEntry(reversalId, LedgerScope.FACULTY,
                faculty.getId(), null, new LedgerReversalRequestDto(null), email));
        verify(entries, never()).save(any());
    }
    private LedgerEntryRequestDto request(LedgerScope scope, UUID facultyId, UUID batchId,
                                          LedgerTransactionType type, BigDecimal amount) {
        return new LedgerEntryRequestDto(scope, facultyId, batchId, type, amount,
                " Fees ", " Description ", LocalDate.of(2026, 1, 1));
    }

    @Test
    void facultyAdminCreatesFacultyAndBatchEntriesWithAuthenticatedCreator() {
        User creator = actor(Role.FACULTY_ADMIN);
        when(faculties.existsById(faculty.getId())).thenReturn(true);
        when(batches.findById(batch.getId())).thenReturn(Optional.of(batch));
        when(entries.save(any(LedgerEntry.class))).thenAnswer(call -> call.getArgument(0));
        var facultyResult = service.createEntry(request(LedgerScope.FACULTY, faculty.getId(), null,
                LedgerTransactionType.INCOME, new BigDecimal("999999999999.99")), email);
        var batchResult = service.createEntry(request(LedgerScope.BATCH, faculty.getId(), batch.getId(),
                LedgerTransactionType.EXPENSE, new BigDecimal("0.01")), email);
        assertEquals(creator.getId(), facultyResult.creatorId());
        assertEquals(LedgerTransactionType.EXPENSE, batchResult.type());
        assertFalse(batchResult.hasReceipt());
        verify(entries, times(2)).save(argThat(entry -> entry.getCreatedBy() == creator
                && entry.getReceiptStorageKey() == null && entry.getReversesEntry() == null));
    }

    @Test
    void representativesCreateOnlyInAssignedBatch() {
        when(batches.findById(batch.getId())).thenReturn(Optional.of(batch));
        when(entries.save(any(LedgerEntry.class))).thenAnswer(call -> call.getArgument(0));
        for (Role role : List.of(Role.MAIN_REP, Role.SUB_REP)) {
            actor(role);
            service.createEntry(request(LedgerScope.BATCH, faculty.getId(), batch.getId(),
                    LedgerTransactionType.INCOME, BigDecimal.ONE), email);
            assertThrows(AccessDeniedException.class, () -> service.createEntry(request(LedgerScope.BATCH,
                    faculty.getId(), UUID.randomUUID(), LedgerTransactionType.INCOME, BigDecimal.ONE), email));
            assertThrows(AccessDeniedException.class, () -> service.createEntry(request(LedgerScope.FACULTY,
                    faculty.getId(), null, LedgerTransactionType.INCOME, BigDecimal.ONE), email));
        }
        verify(entries, times(2)).save(any(LedgerEntry.class));
    }

    @Test
    void studentsAndSystemAdminsCannotCreate() {
        for (Role role : List.of(Role.STUDENT, Role.SYSTEM_ADMIN)) {
            actor(role);
            assertThrows(AccessDeniedException.class, () -> service.createEntry(request(LedgerScope.BATCH,
                    faculty.getId(), batch.getId(), LedgerTransactionType.INCOME, BigDecimal.ONE), email));
        }
        verifyNoInteractions(entries);
    }

    @Test
    void creationRejectsCrossFacultyAndMismatchedBatchFaculty() {
        actor(Role.FACULTY_ADMIN);
        assertThrows(AccessDeniedException.class, () -> service.createEntry(request(LedgerScope.FACULTY,
                UUID.randomUUID(), null, LedgerTransactionType.INCOME, BigDecimal.ONE), email));
        Faculty other = new Faculty(UUID.randomUUID(), "Other");
        Batch otherBatch = new Batch(UUID.randomUUID(), "Other", "2026", new Degree(UUID.randomUUID(), "Other", other));
        when(batches.findById(otherBatch.getId())).thenReturn(Optional.of(otherBatch));
        assertThrows(AccessDeniedException.class, () -> service.createEntry(request(LedgerScope.BATCH,
                faculty.getId(), otherBatch.getId(), LedgerTransactionType.EXPENSE, BigDecimal.ONE), email));
        verifyNoInteractions(entries);
    }

    @Test
    void creationRejectsInvalidAmountsAndScopeCombinations() {
        actor(Role.FACULTY_ADMIN);
        when(faculties.existsById(faculty.getId())).thenReturn(true);
        for (BigDecimal amount : List.of(BigDecimal.ZERO, new BigDecimal("-1"),
                new BigDecimal("1.001"), new BigDecimal("1000000000000.00"))) {
            assertThrows(InvalidOperationException.class, () -> service.createEntry(request(LedgerScope.FACULTY,
                    faculty.getId(), null, LedgerTransactionType.INCOME, amount), email));
        }
        assertThrows(InvalidOperationException.class, () -> service.createEntry(request(LedgerScope.FACULTY,
                faculty.getId(), null, LedgerTransactionType.INCOME, null), email));
        assertThrows(InvalidOperationException.class, () -> service.createEntry(request(LedgerScope.FACULTY,
                faculty.getId(), batch.getId(), LedgerTransactionType.INCOME, BigDecimal.ONE), email));
        assertThrows(InvalidOperationException.class, () -> service.createEntry(request(LedgerScope.BATCH,
                faculty.getId(), null, LedgerTransactionType.INCOME, BigDecimal.ONE), email));
        verifyNoInteractions(entries);
    }
    @Test
    void facultyAdminCanListOwnBatchWithFiltersAndSafeResponse() {
        User user = actor(Role.FACULTY_ADMIN);
        when(batches.findById(batch.getId())).thenReturn(Optional.of(batch));
        var page = PageRequest.of(0, 10);
        var date = LocalDate.of(2026, 1, 1);
        LedgerEntry entry = new LedgerEntry(LedgerScope.BATCH, faculty, batch, LedgerTransactionType.INCOME,
                new BigDecimal("10.00"), "Fees", "Description", date, "private/key", user, null);
        ReflectionTestUtils.setField(entry, "id", UUID.randomUUID());
        when(entries.findBatchEntries(faculty.getId(), batch.getId(), LedgerTransactionType.INCOME,
                "Fees", date, date, page)).thenReturn(new PageImpl<>(List.of(entry)));
        when(entries.findReversedEntryIds(List.of(entry.getId()), LedgerScope.BATCH, faculty.getId(), batch.getId()))
                .thenReturn(List.of());
        var result = service.listEntries(LedgerScope.BATCH, faculty.getId(), batch.getId(),
                LedgerTransactionType.INCOME, " Fees ", date, date, page, email);
        assertTrue(result.getContent().get(0).hasReceipt());
        assertFalse(result.getContent().get(0).hasBeenReversed());
        assertEquals(user.getId(), result.getContent().get(0).creatorId());
    }

    @Test
    void listMarksOriginalReversedEvenWhenReversalIsOutsideTheRequestedPage() {
        when(faculties.existsById(faculty.getId())).thenReturn(true);
        User creator = actor(Role.FACULTY_ADMIN);
        LedgerEntry original = originalEntry(LedgerScope.FACULTY, LedgerTransactionType.INCOME, creator);
        var pageable = PageRequest.of(0, 1);
        when(entries.findFacultyEntries(faculty.getId(), null, null, null, null, pageable))
                .thenReturn(new PageImpl<>(List.of(original), pageable, 2));
        when(entries.findReversedEntryIds(List.of(original.getId()), LedgerScope.FACULTY, faculty.getId(), null))
                .thenReturn(List.of(original.getId()));
        var result = service.listEntries(LedgerScope.FACULTY, faculty.getId(), null, null, null,
                null, null, pageable, email);
        assertTrue(result.getContent().get(0).hasBeenReversed());
    }

    @Test
    void facultySummaryUsesFacultyOnlyTotals() {
        actor(Role.FACULTY_ADMIN);
        when(faculties.existsById(faculty.getId())).thenReturn(true);
        when(entries.sumFacultyEntriesByType(faculty.getId(), LedgerTransactionType.INCOME)).thenReturn(new BigDecimal("12.50"));
        when(entries.sumFacultyEntriesByType(faculty.getId(), LedgerTransactionType.EXPENSE)).thenReturn(new BigDecimal("2.25"));
        LedgerSummaryResponseDto result = service.getSummary(LedgerScope.FACULTY, faculty.getId(), null, email);
        assertEquals("10.25", result.netBalance());
        verify(entries, never()).sumBatchEntriesByType(any(), any(), any());
    }

    @Test
    void summaryKeepsPlainDecimalStringsForLargeTotalsAndNegativeBalances() {
        actor(Role.FACULTY_ADMIN);
        when(faculties.existsById(faculty.getId())).thenReturn(true);
        when(entries.sumFacultyEntriesByType(faculty.getId(), LedgerTransactionType.INCOME))
                .thenReturn(new BigDecimal("1000000000000.05"));
        when(entries.sumFacultyEntriesByType(faculty.getId(), LedgerTransactionType.EXPENSE))
                .thenReturn(new BigDecimal("1000000000000.10"));
        var result = service.getSummary(LedgerScope.FACULTY, faculty.getId(), null, email);
        assertEquals("1000000000000.05", result.totalIncome());
        assertEquals("1000000000000.10", result.totalExpenses());
        assertEquals("-0.05", result.netBalance());
    }

    @Test
    void batchRolesCannotReadOtherBatchOrFacultyScope() {
        for (Role role : List.of(Role.MAIN_REP, Role.SUB_REP, Role.STUDENT)) {
            actor(role);
            assertThrows(AccessDeniedException.class, () -> service.getSummary(LedgerScope.BATCH,
                    faculty.getId(), UUID.randomUUID(), email));
            assertThrows(AccessDeniedException.class, () -> service.getSummary(LedgerScope.FACULTY,
                    faculty.getId(), null, email));
        }
        verifyNoInteractions(entries);
    }

    @Test
    void studentsAndSystemAdminsCannotReadEitherScope() {
        for (Role role : List.of(Role.SYSTEM_ADMIN)) {
            actor(role);
            for (LedgerScope scope : LedgerScope.values()) {
                UUID scopedBatchId = scope == LedgerScope.BATCH ? batch.getId() : null;
                assertThrows(AccessDeniedException.class, () -> service.listEntries(scope, faculty.getId(), scopedBatchId,
                        null, null, null, null, PageRequest.of(0, 10), email));
                assertThrows(AccessDeniedException.class, () -> service.getSummary(scope, faculty.getId(), scopedBatchId, email));
            }
        }
        verifyNoInteractions(entries, faculties, batches);
    }

    @Test
    void studentCanReadOnlyAssignedBatchWithPrivacySafeRowsAndSummary() {
        User student = actor(Role.STUDENT);
        LedgerEntry entry = new LedgerEntry(LedgerScope.BATCH, faculty, batch, LedgerTransactionType.INCOME,
                new BigDecimal("123.40"), "Ayesha Perera student number 1234", "Payment from private@example.test",
                LocalDate.of(2026, 1, 1), "private/receipt-key", student, null);
        UUID entryId = UUID.randomUUID();
        ReflectionTestUtils.setField(entry, "id", entryId);
        var pageable = PageRequest.of(0, 10);
        when(entries.findBatchEntries(faculty.getId(), batch.getId(), null, null, null, null, pageable))
                .thenReturn(new PageImpl<>(List.of(entry), pageable, 1));
        when(entries.findReversedEntryIds(List.of(entryId), LedgerScope.BATCH, faculty.getId(), batch.getId()))
                .thenReturn(List.of());
        when(entries.sumBatchEntriesByType(faculty.getId(), batch.getId(), LedgerTransactionType.INCOME))
                .thenReturn(new BigDecimal("123.40"));
        when(entries.sumBatchEntriesByType(faculty.getId(), batch.getId(), LedgerTransactionType.EXPENSE))
                .thenReturn(new BigDecimal("23.15"));

        var result = service.listEntries(LedgerScope.BATCH, faculty.getId(), batch.getId(), null, null,
                null, null, pageable, email).getContent().get(0);
        assertEquals("123.40", result.amount());
        assertEquals("Batch transaction", result.category());
        assertEquals("Transaction recorded for this batch.", result.description());
        assertNull(result.creatorId());
        assertNull(result.creatorName());
        assertFalse(result.hasReceipt());
        assertEquals("100.25", service.getSummary(LedgerScope.BATCH, faculty.getId(), batch.getId(), email).netBalance());
    }

    @Test
    void studentWithMissingOrInconsistentAssignmentIsDenied() {
        User student = actor(Role.STUDENT);
        student.setBatch(null);
        assertThrows(AccessDeniedException.class, () -> service.getSummary(LedgerScope.BATCH,
                faculty.getId(), batch.getId(), email));

        student.setBatch(new Batch(UUID.randomUUID(), "Other faculty batch", "2026",
                new Degree(UUID.randomUUID(), "Other degree", new Faculty(UUID.randomUUID(), "Other faculty"))));
        assertThrows(AccessDeniedException.class, () -> service.getSummary(LedgerScope.BATCH,
                faculty.getId(), student.getBatch().getId(), email));
        verifyNoInteractions(entries, batches, faculties);
    }

    @Test
    void studentsCannotReadReceiptsEvenForTheirAssignedBatch() {
        actor(Role.STUDENT);
        assertThrows(AccessDeniedException.class, () -> service.readReceipt(UUID.randomUUID(), LedgerScope.BATCH,
                faculty.getId(), batch.getId(), email));
        verifyNoInteractions(entries, storage);
    }

    @Test
    void representativesCanReadOnlyTheirOwnBatch() {
        when(batches.findById(batch.getId())).thenReturn(Optional.of(batch));
        when(entries.findBatchEntries(faculty.getId(), batch.getId(), null, null, null, null, PageRequest.of(0, 10)))
                .thenReturn(new PageImpl<>(List.of()));
        when(entries.sumBatchEntriesByType(faculty.getId(), batch.getId(), LedgerTransactionType.INCOME))
                .thenReturn(BigDecimal.ONE);
        when(entries.sumBatchEntriesByType(faculty.getId(), batch.getId(), LedgerTransactionType.EXPENSE))
                .thenReturn(BigDecimal.ZERO);
        for (Role role : List.of(Role.MAIN_REP, Role.SUB_REP)) {
            actor(role);
            assertTrue(service.listEntries(LedgerScope.BATCH, faculty.getId(), batch.getId(),
                    null, null, null, null, PageRequest.of(0, 10), email).isEmpty());
            assertEquals("1", service.getSummary(LedgerScope.BATCH, faculty.getId(), batch.getId(), email).netBalance());
        }
    }

    @Test
    void invalidScopeAndDatesFailWithoutLedgerQuery() {
        assertThrows(InvalidOperationException.class, () -> service.getSummary(null, faculty.getId(), null, email));
        actor(Role.FACULTY_ADMIN);
        when(faculties.existsById(faculty.getId())).thenReturn(true);
        assertThrows(InvalidOperationException.class, () -> service.listEntries(LedgerScope.FACULTY, faculty.getId(), null,
                null, null, LocalDate.of(2026, 2, 1), LocalDate.of(2026, 1, 1), PageRequest.of(0, 10), email));
        verifyNoInteractions(entries);
    }
}
