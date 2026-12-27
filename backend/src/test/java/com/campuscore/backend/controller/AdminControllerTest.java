package com.campuscore.backend.controller;

import com.campuscore.backend.dto.ActivationStatus;
import com.campuscore.backend.dto.AppointRepRequest;
import com.campuscore.backend.dto.BulkInviteItemStatus;
import com.campuscore.backend.dto.BulkInviteResultItemDto;
import com.campuscore.backend.dto.BulkInviteStudentsRequest;
import com.campuscore.backend.dto.BulkInviteStudentsResponse;
import com.campuscore.backend.dto.PendingInvitationActionRequest;
import com.campuscore.backend.dto.RosterMemberDto;
import com.campuscore.backend.dto.RosterPageResponseDto;
import com.campuscore.backend.dto.SubRepStatusResponseDto;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.exception.GlobalExceptionHandler;
import com.campuscore.backend.service.MagicLinkService;
import com.campuscore.backend.service.RosterAndRepService;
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

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ExtendWith(MockitoExtension.class)
class AdminControllerTest {

    private MockMvc mockMvc;

    @Mock
    private MagicLinkService magicLinkService;

    @Mock
    private RosterAndRepService rosterAndRepService;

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

    @Test
    @DisplayName("POST /api/v1/admin/invite-students/bulk - 200 OK on valid payload")
    void bulkInviteStudents_ValidRequest_Returns200() throws Exception {
        UUID facultyId = UUID.randomUUID();
        UUID batchId = UUID.randomUUID();
        BulkInviteStudentsRequest request = new BulkInviteStudentsRequest();
        request.setFacultyId(facultyId);
        request.setBatchId(batchId);
        request.setEmails(List.of("student1@uom.lk"));

        BulkInviteStudentsResponse response = new BulkInviteStudentsResponse(
                facultyId, batchId, 1, 1, 0, 0,
                List.of(new BulkInviteResultItemDto(1, "student1@uom.lk", BulkInviteItemStatus.SENT, "Sent"))
        );
        when(magicLinkService.bulkInviteStudents(any(BulkInviteStudentsRequest.class), eq(FACULTY_ADMIN_EMAIL)))
                .thenReturn(response);

        mockMvc.perform(post("/api/v1/admin/invite-students/bulk")
                        .principal(() -> FACULTY_ADMIN_EMAIL)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sentCount").value(1))
                .andExpect(jsonPath("$.results[0].status").value("SENT"));
    }

    @Test
    @DisplayName("POST /api/v1/admin/invite-students/bulk - 400 Bad Request on empty emails")
    void bulkInviteStudents_EmptyEmails_Returns400() throws Exception {
        BulkInviteStudentsRequest request = new BulkInviteStudentsRequest();
        request.setFacultyId(UUID.randomUUID());
        request.setBatchId(UUID.randomUUID());
        request.setEmails(List.of());

        mockMvc.perform(post("/api/v1/admin/invite-students/bulk")
                        .principal(() -> FACULTY_ADMIN_EMAIL)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(magicLinkService);
    }

    @Test
    @DisplayName("POST /api/v1/admin/invitations/{action} delegates pending invite actions")
    void pendingInvitationActions_Return200() throws Exception {
        PendingInvitationActionRequest request = new PendingInvitationActionRequest();
        request.setEmail("pending@university.edu");

        mockMvc.perform(post("/api/v1/admin/invitations/resend")
                        .principal(() -> FACULTY_ADMIN_EMAIL)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("success"));

        mockMvc.perform(post("/api/v1/admin/invitations/cancel")
                        .principal(() -> FACULTY_ADMIN_EMAIL)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("success"));

        verify(magicLinkService).resendPendingInvitation("pending@university.edu", FACULTY_ADMIN_EMAIL);
        verify(magicLinkService).cancelPendingInvitation("pending@university.edu", FACULTY_ADMIN_EMAIL);
    }

    @Test
    void pendingInvitationActions_RejectInvalidEmail() throws Exception {
        PendingInvitationActionRequest request = new PendingInvitationActionRequest();
        request.setEmail("not-an-email");

        mockMvc.perform(post("/api/v1/admin/invitations/resend")
                        .principal(() -> FACULTY_ADMIN_EMAIL)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(magicLinkService);
    }

    @Test
    @DisplayName("GET /api/v1/admin/roster - 200 OK delegates filters to service")
    void getRoster_Returns200() throws Exception {
        UUID facultyId = UUID.randomUUID();
        UUID batchId = UUID.randomUUID();
        when(rosterAndRepService.getRoster(facultyId, null, batchId, ActivationStatus.ACTIVE, Role.STUDENT,
                "", 0, 20, FACULTY_ADMIN_EMAIL))
                .thenReturn(new RosterPageResponseDto(List.of(new RosterMemberDto(
                        UUID.randomUUID(), "s1@uom.lk", "Alice", "Perera", Role.STUDENT, ActivationStatus.ACTIVE,
                        facultyId, "Engineering", UUID.randomUUID(), "CSE", batchId, "Batch 24", "2024",
                        Instant.now(), null
                )), 0, 20, 1, 1, false, false));

        mockMvc.perform(get("/api/v1/admin/roster")
                        .principal(() -> FACULTY_ADMIN_EMAIL)
                        .param("facultyId", facultyId.toString())
                        .param("batchId", batchId.toString())
                        .param("status", "ACTIVE")
                        .param("role", "STUDENT"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].email").value("s1@uom.lk"))
                .andExpect(jsonPath("$.items[0].activationStatus").value("ACTIVE"))
                .andExpect(jsonPath("$.totalElements").value(1));
    }

    @Test
    @DisplayName("POST /api/v1/admin/users/{id}/promote-sub-rep and demote-sub-rep return 200")
    void promoteAndDemoteSubRep_Returns200() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID facultyId = UUID.randomUUID();
        UUID degreeId = UUID.randomUUID();
        UUID batchId = UUID.randomUUID();

        when(rosterAndRepService.promoteToSubRep(userId, FACULTY_ADMIN_EMAIL))
                .thenReturn(new SubRepStatusResponseDto(
                        userId, "s1@uom.lk", "Alice", "Perera", Role.SUB_REP,
                        facultyId, "Engineering", degreeId, "CSE", batchId, "Batch 24"));
        when(rosterAndRepService.demoteFromSubRep(userId, FACULTY_ADMIN_EMAIL))
                .thenReturn(new SubRepStatusResponseDto(
                        userId, "s1@uom.lk", "Alice", "Perera", Role.STUDENT,
                        facultyId, "Engineering", degreeId, "CSE", batchId, "Batch 24"));

        mockMvc.perform(post("/api/v1/admin/users/{userId}/promote-sub-rep", userId)
                        .principal(() -> FACULTY_ADMIN_EMAIL))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("SUB_REP"));

        mockMvc.perform(post("/api/v1/admin/users/{userId}/demote-sub-rep", userId)
                        .principal(() -> FACULTY_ADMIN_EMAIL))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("STUDENT"));
    }
}
