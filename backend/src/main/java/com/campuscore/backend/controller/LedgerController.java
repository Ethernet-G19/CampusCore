package com.campuscore.backend.controller;

import com.campuscore.backend.dto.ErrorResponseDto;
import com.campuscore.backend.dto.LedgerEntryRequestDto;
import com.campuscore.backend.dto.LedgerEntryResponseDto;
import com.campuscore.backend.dto.LedgerReversalRequestDto;
import com.campuscore.backend.dto.LedgerSummaryResponseDto;
import com.campuscore.backend.enums.LedgerScope;
import com.campuscore.backend.enums.LedgerTransactionType;
import com.campuscore.backend.service.LedgerService;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.http.MediaType;
import org.springframework.http.HttpHeaders;
import org.springframework.core.io.InputStreamResource;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.security.Principal;
import java.time.LocalDate;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/ledger")
public class LedgerController {
    private final LedgerService ledgerService;

    public LedgerController(LedgerService ledgerService) {
        this.ledgerService = ledgerService;
    }

    @GetMapping
    public ResponseEntity<Page<LedgerEntryResponseDto>> listEntries(
            @RequestParam LedgerScope scope, @RequestParam UUID facultyId,
            @RequestParam(required = false) UUID batchId,
            @RequestParam(required = false) LedgerTransactionType type,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate startDate,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endDate,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size,
            Principal actor) {
        if (page < 0 || size < 1 || size > 100) {
            throw new IllegalArgumentException("Page must be non-negative and size must be between 1 and 100.");
        }
        return ResponseEntity.ok(ledgerService.listEntries(scope, facultyId, batchId, type, category,
                startDate, endDate, PageRequest.of(page, size, Sort.by(Sort.Direction.DESC, "transactionDate", "id")),
                requireActorName(actor)));
    }

    @GetMapping("/summary")
    public ResponseEntity<LedgerSummaryResponseDto> summary(@RequestParam LedgerScope scope,
            @RequestParam UUID facultyId, @RequestParam(required = false) UUID batchId, Principal actor) {
        return ResponseEntity.ok(ledgerService.getSummary(scope, facultyId, batchId, requireActorName(actor)));
    }

    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<LedgerEntryResponseDto> create(@Valid @RequestBody LedgerEntryRequestDto request,
                                                        Principal actor) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ledgerService.createEntry(request, requireActorName(actor)));
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<LedgerEntryResponseDto> createWithReceipt(
            @Valid @RequestPart("entry") LedgerEntryRequestDto request,
            @RequestPart("receipt") MultipartFile receipt, Principal actor) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ledgerService.createEntryWithReceipt(request, receipt, requireActorName(actor)));
    }

    @GetMapping("/{entryId}/receipt")
    public ResponseEntity<InputStreamResource> receipt(@PathVariable UUID entryId,
            @RequestParam LedgerScope scope, @RequestParam UUID facultyId,
            @RequestParam(required = false) UUID batchId, Principal actor) {
        InputStreamResource content = new InputStreamResource(
                ledgerService.readReceipt(entryId, scope, facultyId, batchId, requireActorName(actor)));
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_OCTET_STREAM)
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"receipt\"")
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .header("X-Content-Type-Options", "nosniff")
                .body(content);
    }
    @PostMapping("/{entryId}/reverse")
    public ResponseEntity<LedgerEntryResponseDto> reverse(@PathVariable UUID entryId,
            @RequestParam LedgerScope scope, @RequestParam UUID facultyId,
            @RequestParam(required = false) UUID batchId,
            @Valid @RequestBody(required = false) LedgerReversalRequestDto request, Principal actor) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ledgerService.reverseEntry(entryId, scope, facultyId, batchId, request, requireActorName(actor)));
    }

    private static String requireActorName(Principal actor) {
        String name = actor == null ? null : actor.getName();
        if (name == null || name.isBlank()) {
            throw new BadCredentialsException("Invalid session");
        }
        return name;
    }

    @ExceptionHandler({MissingServletRequestParameterException.class, IllegalArgumentException.class})
    public ResponseEntity<ErrorResponseDto> invalidParameters(Exception exception) {
        return ResponseEntity.badRequest().body(new ErrorResponseDto(400, "Bad Request", exception.getMessage()));
    }
}
