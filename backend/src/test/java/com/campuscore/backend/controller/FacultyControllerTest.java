package com.campuscore.backend.controller;

import com.campuscore.backend.dto.DegreeResponseDto;
import com.campuscore.backend.dto.FacultyRequestDto;
import com.campuscore.backend.dto.FacultyResponseDto;
import com.campuscore.backend.exception.DuplicateResourceException;
import com.campuscore.backend.exception.GlobalExceptionHandler;
import com.campuscore.backend.exception.InvalidOperationException;
import com.campuscore.backend.exception.ResourceNotFoundException;
import com.campuscore.backend.service.FacultyService;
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
class FacultyControllerTest {

    private MockMvc mockMvc;

    @Mock
    private FacultyService facultyService;

    @InjectMocks
    private FacultyController facultyController;

    private final ObjectMapper objectMapper = new ObjectMapper();

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.standaloneSetup(facultyController)
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();
    }

    @Test
    @DisplayName("POST /api/v1/faculties - 201 Created on valid input")
    void createFaculty_ValidInput_Returns201() throws Exception {
        FacultyRequestDto request = new FacultyRequestDto("Faculty of Computing");
        UUID id = UUID.randomUUID();
        FacultyResponseDto response = new FacultyResponseDto(id, "Faculty of Computing");

        when(facultyService.createFaculty(any(FacultyRequestDto.class))).thenReturn(response);

        mockMvc.perform(post("/api/v1/faculties")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(id.toString()))
                .andExpect(jsonPath("$.name").value("Faculty of Computing"));
    }

    @Test
    @DisplayName("POST /api/v1/faculties - 400 Bad Request on blank name")
    void createFaculty_BlankName_Returns400() throws Exception {
        FacultyRequestDto request = new FacultyRequestDto("   ");

        mockMvc.perform(post("/api/v1/faculties")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.details").isArray());
    }

    @Test
    @DisplayName("POST /api/v1/faculties - 409 Conflict on duplicate name")
    void createFaculty_DuplicateName_Returns409() throws Exception {
        FacultyRequestDto request = new FacultyRequestDto("Faculty of Computing");

        when(facultyService.createFaculty(any(FacultyRequestDto.class)))
                .thenThrow(new DuplicateResourceException("Faculty with name 'Faculty of Computing' already exists"));

        mockMvc.perform(post("/api/v1/faculties")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409))
                .andExpect(jsonPath("$.message").value("Faculty with name 'Faculty of Computing' already exists"));
    }

    @Test
    @DisplayName("GET /api/v1/faculties - 200 OK with list")
    void getAllFaculties_Returns200() throws Exception {
        UUID id1 = UUID.randomUUID();
        UUID id2 = UUID.randomUUID();
        when(facultyService.getAllFaculties()).thenReturn(List.of(
                new FacultyResponseDto(id1, "Computing"),
                new FacultyResponseDto(id2, "Engineering")
        ));

        mockMvc.perform(get("/api/v1/faculties"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].name").value("Computing"))
                .andExpect(jsonPath("$[1].name").value("Engineering"));
    }

    @Test
    @DisplayName("GET /api/v1/faculties/{id} - 200 OK when found")
    void getFacultyById_Found_Returns200() throws Exception {
        UUID id = UUID.randomUUID();
        when(facultyService.getFacultyById(id)).thenReturn(new FacultyResponseDto(id, "Computing"));

        mockMvc.perform(get("/api/v1/faculties/{id}", id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(id.toString()))
                .andExpect(jsonPath("$.name").value("Computing"));
    }

    @Test
    @DisplayName("GET /api/v1/faculties/{id} - 404 Not Found when not exists")
    void getFacultyById_NotFound_Returns404() throws Exception {
        UUID id = UUID.randomUUID();
        when(facultyService.getFacultyById(id)).thenThrow(new ResourceNotFoundException("Faculty not found"));

        mockMvc.perform(get("/api/v1/faculties/{id}", id))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404));
    }

    @Test
    @DisplayName("PUT /api/v1/faculties/{id} - 200 OK when updated")
    void updateFaculty_Returns200() throws Exception {
        UUID id = UUID.randomUUID();
        FacultyRequestDto request = new FacultyRequestDto("Updated Computing");
        when(facultyService.updateFaculty(eq(id), any(FacultyRequestDto.class)))
                .thenReturn(new FacultyResponseDto(id, "Updated Computing"));

        mockMvc.perform(put("/api/v1/faculties/{id}", id)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Updated Computing"));
    }

    @Test
    @DisplayName("DELETE /api/v1/faculties/{id} - 204 No Content on success")
    void deleteFaculty_Success_Returns204() throws Exception {
        UUID id = UUID.randomUUID();
        doNothing().when(facultyService).deleteFaculty(id);

        mockMvc.perform(delete("/api/v1/faculties/{id}", id))
                .andExpect(status().isNoContent());
    }

    @Test
    @DisplayName("DELETE /api/v1/faculties/{id} - 409 Conflict when has degrees")
    void deleteFaculty_HasDegrees_Returns409() throws Exception {
        UUID id = UUID.randomUUID();
        doThrow(new InvalidOperationException("Cannot delete faculty with associated degrees"))
                .when(facultyService).deleteFaculty(id);

        mockMvc.perform(delete("/api/v1/faculties/{id}", id))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409));
    }

    @Test
    @DisplayName("GET /api/v1/faculties/{id}/degrees - 200 OK with degrees")
    void getDegreesByFacultyId_Returns200() throws Exception {
        UUID facultyId = UUID.randomUUID();
        when(facultyService.getDegreesByFacultyId(facultyId)).thenReturn(List.of(
                new DegreeResponseDto(UUID.randomUUID(), "Software Engineering", facultyId, "Computing")
        ));

        mockMvc.perform(get("/api/v1/faculties/{id}/degrees", facultyId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].name").value("Software Engineering"));
    }
}
