package com.campuscore.backend.controller;

import com.campuscore.backend.dto.AppointRepRequest;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.exception.GlobalExceptionHandler;
import com.campuscore.backend.service.MagicLinkService;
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

import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ExtendWith(MockitoExtension.class)
class AdminControllerTest {

    private MockMvc mockMvc;

    @Mock
    private MagicLinkService magicLinkService;

    @InjectMocks
    private AdminController adminController;

    private final ObjectMapper objectMapper = new ObjectMapper();
    private static final String FACULTY_ADMIN_EMAIL = "faculty-admin@university.edu";

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.standaloneSetup(adminController)
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();
    }

    @Test
    @DisplayName("POST /api/v1/admin/appoint-rep - 200 OK on valid request")
    void appointRep_ValidRequest_Returns200() throws Exception {
        AppointRepRequest request = new AppointRepRequest();
        request.setEmail("rep@university.edu");
        request.setRole(Role.MAIN_REP);
        request.setFacultyId(UUID.randomUUID());

        doNothing().when(magicLinkService)
                .generateAndSendMagicLink(any(AppointRepRequest.class), eq(FACULTY_ADMIN_EMAIL));

        mockMvc.perform(post("/api/v1/admin/appoint-rep")
                        .principal(() -> FACULTY_ADMIN_EMAIL)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("success"))
                .andExpect(jsonPath("$.message").value("Onboarding invitation sent to rep@university.edu"));

        verify(magicLinkService).generateAndSendMagicLink(any(AppointRepRequest.class), eq(FACULTY_ADMIN_EMAIL));
    }

    @Test
    @DisplayName("POST /api/v1/admin/appoint-rep - 400 Bad Request on invalid email")
    void appointRep_InvalidEmail_Returns400() throws Exception {
        AppointRepRequest request = new AppointRepRequest();
        request.setEmail("not-an-email");
        request.setRole(Role.MAIN_REP);
        request.setFacultyId(UUID.randomUUID());

        mockMvc.perform(post("/api/v1/admin/appoint-rep")
                        .principal(() -> FACULTY_ADMIN_EMAIL)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(magicLinkService);
    }

    @Test
    @DisplayName("POST /api/v1/admin/appoint-rep - 400 Bad Request on missing facultyId")
    void appointRep_MissingFacultyId_Returns400() throws Exception {
        AppointRepRequest request = new AppointRepRequest();
        request.setEmail("rep@university.edu");
        request.setRole(Role.MAIN_REP);
        request.setFacultyId(null);

        mockMvc.perform(post("/api/v1/admin/appoint-rep")
                        .principal(() -> FACULTY_ADMIN_EMAIL)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(magicLinkService);
    }
}
