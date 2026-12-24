package com.campuscore.backend.controller;

import com.campuscore.backend.dto.LedgerEntryResponseDto;
import com.campuscore.backend.enums.LedgerScope;
import com.campuscore.backend.enums.LedgerTransactionType;
import com.campuscore.backend.exception.GlobalExceptionHandler;
import com.campuscore.backend.exception.FileSizeLimitExceededException;
import com.campuscore.backend.service.LedgerService;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class LedgerReceiptControllerTest {
    @Test void oversizedReceiptUsesPayloadTooLargeResponse() throws Exception {
        LedgerService service = mock(LedgerService.class);
        MockMvc mvc = MockMvcBuilders.standaloneSetup(new LedgerController(service))
                .setControllerAdvice(new GlobalExceptionHandler()).build();
        when(service.createEntryWithReceipt(any(), any(), eq("actor")))
                .thenThrow(new FileSizeLimitExceededException("Receipt exceeds the 10 MiB file size limit."));
        String json = "{\"scope\":\"FACULTY\",\"facultyId\":\"" + UUID.randomUUID()
                + "\",\"type\":\"INCOME\",\"amount\":\"1.00\",\"category\":\"Fees\",\"description\":\"Payment\",\"transactionDate\":\"2026-01-01\"}";
        mvc.perform(multipart("/api/v1/ledger")
                .file(new MockMultipartFile("entry", "", "application/json", json.getBytes()))
                .file(new MockMultipartFile("receipt", "receipt.pdf", "application/pdf", "%PDF-1.7".getBytes()))
                .principal(() -> "actor"))
                .andExpect(status().isPayloadTooLarge())
                .andExpect(jsonPath("$.message").value("Receipt exceeds the 10 MiB file size limit."));
    }

    @Test void multipartUploadAndDownloadUseSafeHeaders() throws Exception {
        LedgerService service = mock(LedgerService.class);
        MockMvc mvc = MockMvcBuilders.standaloneSetup(new LedgerController(service))
                .setControllerAdvice(new GlobalExceptionHandler()).build();
        UUID facultyId = UUID.randomUUID();
        UUID entryId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        var response = new LedgerEntryResponseDto(entryId, LedgerScope.FACULTY, facultyId, null,
                LedgerTransactionType.INCOME, "10.00", "Fees", "Payment", LocalDate.of(2026, 1, 1),
                userId, "Test User", null, null, true, false);
        when(service.createEntryWithReceipt(any(), any(), eq("actor"))).thenReturn(response);
        String json = "{\"scope\":\"FACULTY\",\"facultyId\":\"" + facultyId
                + "\",\"type\":\"INCOME\",\"amount\":10,\"category\":\"Fees\",\"description\":\"Payment\",\"transactionDate\":\"2026-01-01\"}";
        mvc.perform(multipart("/api/v1/ledger")
                .file(new MockMultipartFile("entry", "", "application/json", json.getBytes()))
                .file(new MockMultipartFile("receipt", "unsafe.pdf", "application/pdf", "%PDF-1.7".getBytes()))
                .principal(() -> "actor"))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.hasReceipt").value(true))
                .andExpect(jsonPath("$.receiptStorageKey").doesNotExist());
        when(service.readReceipt(entryId, LedgerScope.FACULTY, facultyId, null, "actor"))
                .thenReturn(new ByteArrayInputStream(new byte[] {1, 2, 3}));
        mvc.perform(get("/api/v1/ledger/{entryId}/receipt", entryId).principal(() -> "actor")
                .param("scope", "FACULTY").param("facultyId", facultyId.toString()))
                .andExpect(status().isOk()).andExpect(content().contentType(MediaType.APPLICATION_OCTET_STREAM))
                .andExpect(header().string("Content-Disposition", "attachment; filename=\"receipt\""))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(content().bytes(new byte[] {1, 2, 3}));
    }
}
