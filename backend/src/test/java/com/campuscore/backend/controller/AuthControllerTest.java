package com.campuscore.backend.controller;

import com.campuscore.backend.dto.AuthTokenResponse;
import com.campuscore.backend.dto.RedeemMagicLinkRequest;
import com.campuscore.backend.exception.GlobalExceptionHandler;
import com.campuscore.backend.exception.TokenRefreshException;
import com.campuscore.backend.service.AuthService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ExtendWith(MockitoExtension.class)
class AuthControllerTest {

    @Mock private AuthService authService;
    @InjectMocks private AuthController authController;

    private MockMvc mockMvc;
    private final ObjectMapper objectMapper = new ObjectMapper();

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.standaloneSetup(authController)
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();
    }

    @Test
    void redeemMagicLinkReturnsAccessAndRefreshTokens() throws Exception {
        RedeemMagicLinkRequest request = new RedeemMagicLinkRequest();
        request.setToken("one-time-token");
        request.setFirstName("New");
        request.setPassword("test-password-123");
        request.setLastName("Rep");
        when(authService.redeemMagicLink(any(RedeemMagicLinkRequest.class)))
                .thenReturn(new AuthTokenResponse("signed.jwt.value", "refresh-value", "Bearer"));

        mockMvc.perform(post("/api/v1/auth/magic-link/redeem")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken").value("signed.jwt.value"))
                .andExpect(jsonPath("$.refreshToken").value("refresh-value"))
                .andExpect(jsonPath("$.tokenType").value("Bearer"));
    }

    @Test
    void refreshEndpointRotatesSuppliedRefreshToken() throws Exception {
        when(authService.refresh("old-refresh-value"))
                .thenReturn(new AuthTokenResponse("new.jwt.value", "new-refresh-value", "Bearer"));

        mockMvc.perform(post("/api/v1/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"refreshToken\":\"old-refresh-value\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken").value("new.jwt.value"))
                .andExpect(jsonPath("$.refreshToken").value("new-refresh-value"));

        verify(authService).refresh("old-refresh-value");
    }

    @Test
    void redeemMagicLinkRequiresTokenAndNames() throws Exception {
        mockMvc.perform(post("/api/v1/auth/magic-link/redeem")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"token\":\" \",\"firstName\":\"\",\"lastName\":\"\"}"))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(authService);
    }

    @Test
    void invalidRefreshTokenReturnsUnauthorized() throws Exception {
        when(authService.refresh("expired-value"))
                .thenThrow(new TokenRefreshException("redacted", "expired"));

        mockMvc.perform(post("/api/v1/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"refreshToken\":\"expired-value\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("Refresh token is invalid, expired, or revoked."));
    }
}
