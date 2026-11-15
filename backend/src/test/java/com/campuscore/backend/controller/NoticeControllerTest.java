package com.campuscore.backend.controller;

import com.campuscore.backend.dto.NoticeRequestDto;
import com.campuscore.backend.dto.NoticeResponseDto;
import com.campuscore.backend.enums.NoticeAudience;
import com.campuscore.backend.enums.NoticeCategory;
import com.campuscore.backend.exception.GlobalExceptionHandler;
import com.campuscore.backend.exception.NoticeValidationException;
import com.campuscore.backend.service.NoticeService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ExtendWith(MockitoExtension.class)
class NoticeControllerTest {

    private static final String ACTOR_EMAIL = "admin@campus.edu";

    private MockMvc mockMvc;
    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    @Mock private NoticeService noticeService;
    @InjectMocks private NoticeController noticeController;

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.standaloneSetup(noticeController)
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();
    }

    @Test
    void postNoticeReturnsCreated() throws Exception {
        UUID noticeId = UUID.randomUUID();
        NoticeRequestDto request = new NoticeRequestDto("Exam", "Details", NoticeCategory.ACADEMIC,
                NoticeAudience.GENERAL, null);
        NoticeResponseDto response = new NoticeResponseDto(noticeId, "Exam", "Details",
                NoticeCategory.ACADEMIC, NoticeAudience.GENERAL, UUID.randomUUID(), "System Admin",
                null, null, Instant.parse("2026-10-28T10:00:00Z"));
        when(noticeService.publishNotice(any(NoticeRequestDto.class), eq(ACTOR_EMAIL))).thenReturn(response);

        mockMvc.perform(post("/api/v1/notices").principal(() -> ACTOR_EMAIL)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(noticeId.toString()))
                .andExpect(jsonPath("$.audience").value("GENERAL"));
    }

    @Test
    void postNoticeRejectsBlankTitle() throws Exception {
        NoticeRequestDto request = new NoticeRequestDto(" ", "Details", NoticeCategory.ACADEMIC,
                NoticeAudience.GENERAL, null);

        mockMvc.perform(post("/api/v1/notices").principal(() -> ACTOR_EMAIL)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));
    }

    @Test
    void postNoticeReturnsForbiddenForReadOnlyPublisher() throws Exception {
        NoticeRequestDto request = new NoticeRequestDto("Exam", "Details", NoticeCategory.ACADEMIC,
                NoticeAudience.FACULTY, UUID.randomUUID());
        when(noticeService.publishNotice(any(NoticeRequestDto.class), eq(ACTOR_EMAIL)))
                .thenThrow(new AccessDeniedException("Your role is read-only for notices."));

        mockMvc.perform(post("/api/v1/notices").principal(() -> ACTOR_EMAIL)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value(403));
    }

    @Test
    void postNoticeReturnsBadRequestForInvalidAudienceFacultyCombination() throws Exception {
        NoticeRequestDto request = new NoticeRequestDto("Exam", "Details", NoticeCategory.ACADEMIC,
                NoticeAudience.GENERAL, UUID.randomUUID());
        when(noticeService.publishNotice(any(NoticeRequestDto.class), eq(ACTOR_EMAIL)))
                .thenThrow(new NoticeValidationException("GENERAL notices must not specify a faculty."));

        mockMvc.perform(post("/api/v1/notices").principal(() -> ACTOR_EMAIL)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("GENERAL notices must not specify a faculty."));
    }

    @Test
    void getNoticesAcceptsCategoryFilter() throws Exception {
        when(noticeService.getNotices(NoticeCategory.ACADEMIC, ACTOR_EMAIL)).thenReturn(List.of());

        mockMvc.perform(get("/api/v1/notices").principal(() -> ACTOR_EMAIL)
                        .param("category", "ACADEMIC"))
                .andExpect(status().isOk())
                .andExpect(content().json("[]"));
    }

    @Test
    void getNoticesRejectsUnknownCategory() throws Exception {
        mockMvc.perform(get("/api/v1/notices").principal(() -> ACTOR_EMAIL)
                        .param("category", "SPORTS"))
                .andExpect(status().isBadRequest());
    }
}
