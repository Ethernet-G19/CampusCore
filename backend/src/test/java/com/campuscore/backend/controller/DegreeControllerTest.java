package com.campuscore.backend.controller;

import com.campuscore.backend.dto.BatchResponseDto;
import com.campuscore.backend.dto.DegreeRequestDto;
import com.campuscore.backend.dto.DegreeResponseDto;
import com.campuscore.backend.exception.DuplicateResourceException;
import com.campuscore.backend.exception.GlobalExceptionHandler;
import com.campuscore.backend.exception.ResourceNotFoundException;
import com.campuscore.backend.service.DegreeService;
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
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ExtendWith(MockitoExtension.class)
class DegreeControllerTest {
    private static final String ACTOR_EMAIL = "admin@campus.edu";

    private MockMvc mockMvc;

    @Mock
    private DegreeService degreeService;

    @InjectMocks
    private DegreeController degreeController;

    private final ObjectMapper objectMapper = new ObjectMapper();

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.standaloneSetup(degreeController)
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();
    }

    @Test
    @DisplayName("POST /api/v1/degrees - 201 Created on valid input")
    void createDegree_ValidInput_Returns201() throws Exception {
        UUID facultyId = UUID.randomUUID();
        UUID degreeId = UUID.randomUUID();
        DegreeRequestDto request = new DegreeRequestDto("Software Engineering", facultyId);
        DegreeResponseDto response = new DegreeResponseDto(degreeId, "Software Engineering", facultyId, "Computing");

        when(degreeService.createDegree(any(DegreeRequestDto.class))).thenReturn(response);

        mockMvc.perform(post("/api/v1/degrees")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(degreeId.toString()))
                .andExpect(jsonPath("$.name").value("Software Engineering"))
                .andExpect(jsonPath("$.facultyId").value(facultyId.toString()));
    }

    @Test
    @DisplayName("POST /api/v1/degrees - 400 Bad Request when facultyId is null")
    void createDegree_NullFacultyId_Returns400() throws Exception {
        DegreeRequestDto request = new DegreeRequestDto("Software Engineering", null);

        mockMvc.perform(post("/api/v1/degrees")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));
    }

    @Test
    @DisplayName("POST /api/v1/degrees - 409 Conflict on duplicate name in faculty")
    void createDegree_DuplicateName_Returns409() throws Exception {
        UUID facultyId = UUID.randomUUID();
        DegreeRequestDto request = new DegreeRequestDto("SE", facultyId);

        when(degreeService.createDegree(any(DegreeRequestDto.class)))
                .thenThrow(new DuplicateResourceException("Degree already exists in faculty"));

        mockMvc.perform(post("/api/v1/degrees")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409));
    }

    @Test
    @DisplayName("GET /api/v1/degrees - 200 OK")
    void getAllDegrees_Returns200() throws Exception {
        when(degreeService.getAllDegrees(null)).thenReturn(List.of(
                new DegreeResponseDto(UUID.randomUUID(), "SE", UUID.randomUUID(), "Computing")
        ));

        mockMvc.perform(get("/api/v1/degrees"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));
    }

    @Test
    @DisplayName("GET /api/v1/degrees?facultyId=... - 200 OK with filter")
    void getAllDegrees_WithFilter_Returns200() throws Exception {
        UUID facultyId = UUID.randomUUID();
        when(degreeService.getAllDegrees(facultyId)).thenReturn(List.of(
                new DegreeResponseDto(UUID.randomUUID(), "SE", facultyId, "Computing")
        ));

        mockMvc.perform(get("/api/v1/degrees").param("facultyId", facultyId.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].facultyId").value(facultyId.toString()));
    }

    @Test
    @DisplayName("GET /api/v1/degrees/{id} - 404 Not Found when not exists")
    void getDegreeById_NotFound_Returns404() throws Exception {
        UUID id = UUID.randomUUID();
        when(degreeService.getDegreeById(id)).thenThrow(new ResourceNotFoundException("Degree not found"));

        mockMvc.perform(get("/api/v1/degrees/{id}", id))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("DELETE /api/v1/degrees/{id} - 204 No Content")
    void deleteDegree_Returns204() throws Exception {
        UUID id = UUID.randomUUID();
        doNothing().when(degreeService).deleteDegree(id);

        mockMvc.perform(delete("/api/v1/degrees/{id}", id))
                .andExpect(status().isNoContent());
    }

    @Test
    @DisplayName("GET /api/v1/degrees/{id}/batches - 200 OK")
    void getBatchesByDegreeId_Returns200() throws Exception {
        UUID degreeId = UUID.randomUUID();
        when(degreeService.getBatchesByDegreeId(degreeId, ACTOR_EMAIL)).thenReturn(List.of(
                new BatchResponseDto(UUID.randomUUID(), "Batch 2024", "2024", degreeId, "SE")
        ));

        mockMvc.perform(get("/api/v1/degrees/{id}/batches", degreeId).principal(() -> ACTOR_EMAIL))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].name").value("Batch 2024"));
    }
}
