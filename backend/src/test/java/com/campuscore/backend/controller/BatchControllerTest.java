package com.campuscore.backend.controller;

import com.campuscore.backend.dto.BatchRequestDto;
import com.campuscore.backend.dto.BatchResponseDto;
import com.campuscore.backend.exception.DuplicateResourceException;
import com.campuscore.backend.exception.GlobalExceptionHandler;
import com.campuscore.backend.exception.ResourceNotFoundException;
import com.campuscore.backend.service.BatchService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ExtendWith(MockitoExtension.class)
class BatchControllerTest {
    private static final String ADMIN_EMAIL = "admin@campus.edu";

    private MockMvc mockMvc;

    @Mock
    private BatchService batchService;

    @InjectMocks
    private BatchController batchController;

    private final ObjectMapper objectMapper = new ObjectMapper();

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.standaloneSetup(batchController)
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();
    }

    @Test
    @DisplayName("POST /api/v1/batches - 201 Created on valid input")
    void createBatch_ValidInput_Returns201() throws Exception {
        UUID degreeId = UUID.randomUUID();
        UUID batchId = UUID.randomUUID();
        BatchRequestDto request = new BatchRequestDto("Batch 2024", "2024", degreeId);
        BatchResponseDto response = new BatchResponseDto(batchId, "Batch 2024", "2024", degreeId, "SE");

        when(batchService.createBatch(any(BatchRequestDto.class), eq(ADMIN_EMAIL))).thenReturn(response);

        mockMvc.perform(post("/api/v1/batches")
                        .principal(() -> ADMIN_EMAIL)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(batchId.toString()))
                .andExpect(jsonPath("$.name").value("Batch 2024"))
                .andExpect(jsonPath("$.year").value("2024"))
                .andExpect(jsonPath("$.degreeId").value(degreeId.toString()));
    }

    @Test
    @DisplayName("POST /api/v1/batches - 400 Bad Request on invalid year format")
    void createBatch_InvalidYear_Returns400() throws Exception {
        UUID degreeId = UUID.randomUUID();
        BatchRequestDto request = new BatchRequestDto("Batch 2024", "24", degreeId);

        mockMvc.perform(post("/api/v1/batches")
                        .principal(() -> ADMIN_EMAIL)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));
    }

    @Test
    @DisplayName("POST /api/v1/batches - 409 Conflict on duplicate batch name in degree")
    void createBatch_DuplicateName_Returns409() throws Exception {
        UUID degreeId = UUID.randomUUID();
        BatchRequestDto request = new BatchRequestDto("Batch 2024", "2024", degreeId);

        when(batchService.createBatch(any(BatchRequestDto.class), eq(ADMIN_EMAIL)))
                .thenThrow(new DuplicateResourceException("Batch already exists in degree"));

        mockMvc.perform(post("/api/v1/batches")
                        .principal(() -> ADMIN_EMAIL)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409));
    }

    @Test
    @DisplayName("GET /api/v1/batches - 200 OK")
    void getAllBatches_Returns200() throws Exception {
        when(batchService.getAllBatches(null, ADMIN_EMAIL)).thenReturn(List.of(
                new BatchResponseDto(UUID.randomUUID(), "Batch 2024", "2024", UUID.randomUUID(), "SE")
        ));

        mockMvc.perform(get("/api/v1/batches").principal(() -> ADMIN_EMAIL))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));
    }

    @Test
    @DisplayName("GET /api/v1/batches?degreeId=... - 200 OK with filter")
    void getAllBatches_WithFilter_Returns200() throws Exception {
        UUID degreeId = UUID.randomUUID();
        when(batchService.getAllBatches(degreeId, ADMIN_EMAIL)).thenReturn(List.of(
                new BatchResponseDto(UUID.randomUUID(), "Batch 2024", "2024", degreeId, "SE")
        ));

        mockMvc.perform(get("/api/v1/batches")
                        .param("degreeId", degreeId.toString())
                        .principal(() -> ADMIN_EMAIL))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].degreeId").value(degreeId.toString()));
    }

    @Test
    @DisplayName("GET /api/v1/batches/{id} - 404 Not Found when not exists")
    void getBatchById_NotFound_Returns404() throws Exception {
        UUID id = UUID.randomUUID();
        when(batchService.getBatchById(id, ADMIN_EMAIL)).thenThrow(new ResourceNotFoundException("Batch not found"));

        mockMvc.perform(get("/api/v1/batches/{id}", id).principal(() -> ADMIN_EMAIL))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("PUT /api/v1/batches/{id} - 200 OK")
    void updateBatch_Returns200() throws Exception {
        UUID id = UUID.randomUUID();
        UUID degreeId = UUID.randomUUID();
        BatchRequestDto request = new BatchRequestDto("Batch 2024 Updated", "2024", degreeId);
        BatchResponseDto response = new BatchResponseDto(id, "Batch 2024 Updated", "2024", degreeId, "SE");

        when(batchService.updateBatch(eq(id), any(BatchRequestDto.class), eq(ADMIN_EMAIL))).thenReturn(response);

        mockMvc.perform(put("/api/v1/batches/{id}", id)
                        .principal(() -> ADMIN_EMAIL)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Batch 2024 Updated"));
    }

    @Test
    @DisplayName("DELETE /api/v1/batches/{id} - 204 No Content")
    void deleteBatch_Returns204() throws Exception {
        UUID id = UUID.randomUUID();
        doNothing().when(batchService).deleteBatch(id, ADMIN_EMAIL);

        mockMvc.perform(delete("/api/v1/batches/{id}", id).principal(() -> ADMIN_EMAIL))
                .andExpect(status().isNoContent());
    }
}
