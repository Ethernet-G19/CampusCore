package com.campuscore.backend.service;

import com.campuscore.backend.dto.LedgerEntryRequestDto;
import com.campuscore.backend.dto.LedgerEntryResponseDto;
import com.campuscore.backend.dto.LedgerReversalRequestDto;
import com.campuscore.backend.dto.LedgerSummaryResponseDto;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.LedgerEntry;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.LedgerScope;
import com.campuscore.backend.enums.LedgerTransactionType;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.exception.InvalidOperationException;
import com.campuscore.backend.exception.DuplicateResourceException;
import com.campuscore.backend.exception.ResourceNotFoundException;
import com.campuscore.backend.repository.BatchRepository;
import com.campuscore.backend.repository.FacultyRepository;
import com.campuscore.backend.repository.LedgerEntryRepository;
import com.campuscore.backend.repository.UserRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import java.io.InputStream;
import java.io.IOException;
import java.io.FileNotFoundException;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;
import java.util.Set;
import java.util.List;
import java.util.stream.Collectors;

@Service
@Transactional(readOnly = true)
public class LedgerService {
    private static final Logger log = LoggerFactory.getLogger(LedgerService.class);
    private final StorageService storageService;
    private final LedgerEntryRepository ledgerEntryRepository;
    private final UserRepository userRepository;
    private final FacultyRepository facultyRepository;
    private final BatchRepository batchRepository;

    public LedgerService(LedgerEntryRepository ledgerEntryRepository, UserRepository userRepository,
                         FacultyRepository facultyRepository, BatchRepository batchRepository, StorageService storageService) {
        this.storageService = storageService;
        this.ledgerEntryRepository = ledgerEntryRepository;
        this.userRepository = userRepository;
        this.facultyRepository = facultyRepository;
        this.batchRepository = batchRepository;
    }

    @Transactional
    public LedgerEntryResponseDto createEntry(LedgerEntryRequestDto request, String actorEmail) {
        return createEntryInternal(request, null, actorEmail);
    }

    @Transactional
    public LedgerEntryResponseDto createEntryWithReceipt(LedgerEntryRequestDto request, MultipartFile receipt, String actorEmail) {
        if (receipt == null || receipt.isEmpty()) {
            throw new IllegalArgumentException("Receipt must not be empty.");
        }
        return createEntryInternal(request, receipt, actorEmail);
    }

    private LedgerEntryResponseDto createEntryInternal(LedgerEntryRequestDto request, MultipartFile receipt, String actorEmail) {
        if (request == null) {
            throw new InvalidOperationException("Ledger entry is required.");
        }
        User actor = authorizeScope(request.scope(), request.facultyId(), request.batchId(), actorEmail);
        requireLedgerWriteAccess(actor);
        BigDecimal amount = request.amount();
        if (amount == null || amount.signum() <= 0 || amount.scale() > 2
                || amount.compareTo(new BigDecimal("999999999999.99")) > 0) {
            throw new InvalidOperationException("Amount must be positive and fit NUMERIC(14,2).");
        }
        if (request.type() == null || request.transactionDate() == null
                || request.category() == null || request.category().isBlank()
                || request.category().trim().length() > 100
                || request.description() == null || request.description().isBlank()) {
            throw new InvalidOperationException("Transaction type, category, description and date are required.");
        }
        Batch batch = request.scope() == LedgerScope.BATCH
                ? batchRepository.findById(request.batchId())
                    .orElseThrow(() -> new ResourceNotFoundException("Batch not found with ID: " + request.batchId()))
                : null;
        String receiptKey = null;
        if (receipt != null) {
            if (!TransactionSynchronizationManager.isActualTransactionActive()
                    || !TransactionSynchronizationManager.isSynchronizationActive()) {
                throw new IllegalStateException("Receipt uploads require an active transaction.");
            }
            try (InputStream input = receipt.getInputStream()) {
                receiptKey = storageService.store(input, receipt.getContentType());
                final String storedKey = receiptKey;
                try {
                TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                    @Override
                    public void afterCompletion(int status) {
                        if (status == STATUS_ROLLED_BACK) {
                            try { storageService.delete(storedKey); }
                            catch (IOException | RuntimeException ex) { log.error("Failed to clean up rolled-back receipt", ex); }
                        }
                    }
                });
                } catch (RuntimeException ex) {
                    try { storageService.delete(storedKey); }
                    catch (IOException | RuntimeException cleanup) { ex.addSuppressed(cleanup); }
                    throw ex;
                }
            } catch (IOException ex) {
                throw new IllegalStateException("Receipt storage is unavailable.", ex);
            }
        }
        LedgerEntry entry = new LedgerEntry(request.scope(), actor.getFaculty(), batch, request.type(), amount,
                request.category().trim(), request.description().trim(), request.transactionDate(), receiptKey, actor, null);
        return LedgerEntryResponseDto.fromEntity(ledgerEntryRepository.save(entry));
    }
    @Transactional
    public LedgerEntryResponseDto reverseEntry(UUID originalId, LedgerScope scope, UUID facultyId, UUID batchId,
                                               LedgerReversalRequestDto request, String actorEmail) {
        User actor = authorizeScope(scope, facultyId, batchId, actorEmail);
        requireLedgerWriteAccess(actor);
        if (originalId == null) {
            throw new InvalidOperationException("Original entry ID is required.");
        }
        String reason = request == null ? null : request.reason();
        if (reason != null && reason.length() > 1000) {
            throw new InvalidOperationException("Reversal reason must not exceed 1000 characters.");
        }
        // The lock is held until this transaction commits, serializing reversal attempts on the original.
        LedgerEntry original = (scope == LedgerScope.FACULTY
                ? ledgerEntryRepository.findByIdAndScopeAndFaculty_IdAndBatchIsNull(originalId, scope, facultyId)
                : ledgerEntryRepository.findByIdAndScopeAndFaculty_IdAndBatch_Id(originalId, scope, facultyId, batchId))
                .orElseThrow(() -> new ResourceNotFoundException("Ledger entry not found."));
        if (original.getReversesEntry() != null) {
            throw new InvalidOperationException("A reversal cannot itself be reversed.");
        }
        boolean alreadyReversed = (scope == LedgerScope.FACULTY
                ? ledgerEntryRepository.findByReversesEntry_IdAndScopeAndFaculty_IdAndBatchIsNull(originalId, scope, facultyId)
                : ledgerEntryRepository.findByReversesEntry_IdAndScopeAndFaculty_IdAndBatch_Id(originalId, scope, facultyId, batchId))
                .isPresent();
        if (alreadyReversed) {
            throw new DuplicateResourceException("Ledger entry has already been reversed.");
        }
        LedgerTransactionType opposite = original.getType() == LedgerTransactionType.INCOME
                ? LedgerTransactionType.EXPENSE : LedgerTransactionType.INCOME;
        String description = "Reversal of entry " + originalId;
        if (reason != null && !reason.isBlank()) {
            description += ": " + reason.trim();
        }
        LedgerEntry reversal = new LedgerEntry(original.getScope(), original.getFaculty(), original.getBatch(),
                opposite, original.getAmount(), original.getCategory(), description, LocalDate.now(ZoneOffset.UTC),
                null, actor, original);
        return LedgerEntryResponseDto.fromEntity(ledgerEntryRepository.save(reversal));
    }
    public InputStream readReceipt(UUID entryId, LedgerScope scope, UUID facultyId, UUID batchId, String actorEmail) {
        User actor = authorizeScope(scope, facultyId, batchId, actorEmail);
        if (actor.getRole() == Role.STUDENT) {
            throw new AccessDeniedException("Students cannot access receipts until student visibility is supported.");
        }
        if (entryId == null) throw new InvalidOperationException("Entry ID is required.");
        LedgerEntry entry = (scope == LedgerScope.FACULTY
                ? ledgerEntryRepository.findReceiptByIdAndScopeAndFaculty_IdAndBatchIsNull(entryId, scope, facultyId)
                : ledgerEntryRepository.findReceiptByIdAndScopeAndFaculty_IdAndBatch_Id(entryId, scope, facultyId, batchId))
                .orElseThrow(() -> new ResourceNotFoundException("Ledger entry not found."));
        if (entry.getReceiptStorageKey() == null || entry.getReceiptStorageKey().isBlank()) {
            throw new ResourceNotFoundException("Receipt not found.");
        }
        try {
            return storageService.read(entry.getReceiptStorageKey());
        } catch (FileNotFoundException ex) {
            throw new ResourceNotFoundException("Receipt not found.");
        } catch (IOException | IllegalArgumentException ex) {
            throw new IllegalStateException("Receipt storage is unavailable.", ex);
        }
    }
    public Page<LedgerEntryResponseDto> listEntries(LedgerScope scope, UUID facultyId, UUID batchId,
            LedgerTransactionType type, String category, LocalDate startDate, LocalDate endDate,
            Pageable pageable, String actorEmail) {
        User actor = authorizeScope(scope, facultyId, batchId, actorEmail);
        if (pageable == null || pageable.isUnpaged()) {
            throw new InvalidOperationException("Pagination is required.");
        }
        if (startDate != null && endDate != null && startDate.isAfter(endDate)) {
            throw new InvalidOperationException("Start date must not be after end date.");
        }
        // Category names are private in the Student response. Ignore caller supplied
        // category filters as well, so totalElements cannot be used to infer hidden
        // category values or counts.
        String filterCategory = actor.getRole() == Role.STUDENT || category == null || category.isBlank()
                ? null : category.trim();
        Page<LedgerEntry> page = (scope == LedgerScope.FACULTY
                ? ledgerEntryRepository.findFacultyEntries(facultyId, type, filterCategory, startDate, endDate, pageable)
                : ledgerEntryRepository.findBatchEntries(facultyId, batchId, type, filterCategory, startDate, endDate, pageable));
        List<UUID> pageIds = page.getContent().stream().map(LedgerEntry::getId).toList();
        Set<UUID> reversedIds = pageIds.isEmpty() ? Set.of() : ledgerEntryRepository
                .findReversedEntryIds(pageIds, scope, facultyId, batchId).stream().collect(Collectors.toSet());
        return page.map(entry -> actor.getRole() == Role.STUDENT
                ? LedgerEntryResponseDto.forStudent(entry, reversedIds.contains(entry.getId()))
                : LedgerEntryResponseDto.fromEntity(entry, reversedIds.contains(entry.getId())));
    }

    // Faculty scope includes only faculty entries; batch entries have separate summaries.
    public LedgerSummaryResponseDto getSummary(LedgerScope scope, UUID facultyId, UUID batchId, String actorEmail) {
        authorizeScope(scope, facultyId, batchId, actorEmail);
        BigDecimal income = total(scope, facultyId, batchId, LedgerTransactionType.INCOME);
        BigDecimal expenses = total(scope, facultyId, batchId, LedgerTransactionType.EXPENSE);
        return new LedgerSummaryResponseDto(income.toPlainString(), expenses.toPlainString(), income.subtract(expenses).toPlainString());
    }

    private BigDecimal total(LedgerScope scope, UUID facultyId, UUID batchId, LedgerTransactionType type) {
        BigDecimal result = scope == LedgerScope.FACULTY
                ? ledgerEntryRepository.sumFacultyEntriesByType(facultyId, type)
                : ledgerEntryRepository.sumBatchEntriesByType(facultyId, batchId, type);
        return result == null ? BigDecimal.ZERO : result;
    }

    private User authorizeScope(LedgerScope scope, UUID facultyId, UUID batchId, String actorEmail) {
        if (scope == null || facultyId == null
                || (scope == LedgerScope.FACULTY && batchId != null)
                || (scope == LedgerScope.BATCH && batchId == null)) {
            throw new InvalidOperationException("Provide a faculty and a batch only for batch scope.");
        }
        if (actorEmail == null || actorEmail.isBlank()) {
            throw new AccessDeniedException("Authenticated account was not found.");
        }
        User actor = userRepository.findWithOrganizationByEmailIgnoreCase(actorEmail)
                .orElseThrow(() -> new AccessDeniedException("Authenticated account was not found."));
        Role role = actor.getRole();
        if (role != Role.FACULTY_ADMIN && role != Role.MAIN_REP && role != Role.SUB_REP && role != Role.STUDENT) {
            throw new AccessDeniedException("Your role cannot access financial records.");
        }
        if (actor.getFaculty() == null || !facultyId.equals(actor.getFaculty().getId())) {
            throw new AccessDeniedException("You cannot access financial records outside your faculty.");
        }
        if (role == Role.STUDENT) {
            Batch assignedBatch = actor.getBatch();
            if (scope != LedgerScope.BATCH || assignedBatch == null || assignedBatch.getId() == null
                    || !batchId.equals(assignedBatch.getId()) || assignedBatch.getDegree() == null
                    || assignedBatch.getDegree().getFaculty() == null
                    || !facultyId.equals(assignedBatch.getDegree().getFaculty().getId())) {
                throw new AccessDeniedException("Students can only access their valid assigned batch ledger.");
            }
            return actor;
        }
        if (role != Role.FACULTY_ADMIN
                && (scope != LedgerScope.BATCH || actor.getBatch() == null
                    || !batchId.equals(actor.getBatch().getId()))) {
            throw new AccessDeniedException("You cannot access financial records outside your assigned batch.");
        }
        if (scope == LedgerScope.FACULTY) {
            if (!facultyRepository.existsById(facultyId)) {
                throw new ResourceNotFoundException("Faculty not found with ID: " + facultyId);
            }
        } else {
            Batch batch = batchRepository.findById(batchId)
                    .orElseThrow(() -> new ResourceNotFoundException("Batch not found with ID: " + batchId));
            if (batch.getDegree() == null || batch.getDegree().getFaculty() == null
                    || !facultyId.equals(batch.getDegree().getFaculty().getId())) {
                throw new AccessDeniedException("The selected batch does not belong to the selected faculty.");
            }
        }
        return actor;
    }

    private void requireLedgerWriteAccess(User actor) {
        if (actor.getRole() == Role.STUDENT) {
            throw new AccessDeniedException("Students have read-only access to batch financial records.");
        }
    }
}
