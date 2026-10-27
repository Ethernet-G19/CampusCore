package com.campuscore.backend.service;

import com.campuscore.backend.dto.AuthTokenResponse;
import com.campuscore.backend.dto.RedeemMagicLinkRequest;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.MagicLinkToken;
import com.campuscore.backend.entity.RefreshToken;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.exception.InvalidOperationException;
import com.campuscore.backend.repository.MagicLinkTokenRepository;
import com.campuscore.backend.repository.UserRepository;
import com.campuscore.backend.security.JwtService;
import com.campuscore.backend.security.RefreshTokenService;
import com.campuscore.backend.util.SecurityUtils;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    private static final String RAW_TOKEN = "one-time-invitation";
    private static final String JWT_SECRET = "3cfa76ef14937c1c0ea519f8fc057a80fcd04a7420f8e8bcd0a7567c272e007b";

    @Mock private MagicLinkTokenRepository magicLinkTokenRepository;
    @Mock private UserRepository userRepository;
    @Mock private RefreshTokenService refreshTokenService;
    private JwtService jwtService;
    @InjectMocks private AuthService authService;

    private Faculty faculty;
    private Batch batch;
    private MagicLinkToken invitation;

    @BeforeEach
    void setUp() {
        jwtService = new JwtService();
        ReflectionTestUtils.setField(jwtService, "secretKey", JWT_SECRET);
        ReflectionTestUtils.setField(jwtService, "jwtExpiration", 900000L);
        authService = new AuthService(magicLinkTokenRepository, userRepository, jwtService, refreshTokenService, new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder());

        faculty = new Faculty(UUID.randomUUID(), "Computing");
        Degree degree = new Degree(UUID.randomUUID(), "Software Engineering", faculty);
        batch = new Batch(UUID.randomUUID(), "2025 Intake", "2025", degree);
        invitation = new MagicLinkToken();
        invitation.setTokenHash(SecurityUtils.hashToken(RAW_TOKEN));
        invitation.setEmail("rep@campus.edu");
        invitation.setAssignedRole(Role.MAIN_REP);
        invitation.setFaculty(faculty);
        invitation.setBatch(batch);
        invitation.setExpiresAt(Instant.now().plusSeconds(600));
    }

    @Test
    void redeemCreatesActivatedUserAndReturnsValidJwtAndRefreshToken() {
        when(magicLinkTokenRepository.findForRedemptionByTokenHash(SecurityUtils.hashToken(RAW_TOKEN)))
                .thenReturn(Optional.of(invitation));
        when(userRepository.findWithOrganizationByEmailIgnoreCase("rep@campus.edu")).thenReturn(Optional.empty());
        when(userRepository.saveAndFlush(any(User.class))).thenAnswer(call -> call.getArgument(0));
        RefreshToken refreshToken = new RefreshToken();
        refreshToken.setRawToken("new-refresh-token");
        when(refreshTokenService.createRefreshToken(any(User.class))).thenReturn(refreshToken);

        AuthTokenResponse response = authService.redeemMagicLink(request());

        assertEquals("rep@campus.edu", jwtService.extractUsername(response.accessToken()));
        User created = userArgument();
        assertEquals(Role.MAIN_REP, created.getRole());
        assertTrue(created.isEnabled());
        assertEquals(faculty, created.getFaculty());
        assertEquals(batch, created.getBatch());
        assertEquals("new-refresh-token", response.refreshToken());
        assertEquals("Bearer", response.tokenType());
        assertTrue(invitation.isUsed());
        verify(magicLinkTokenRepository).save(invitation);
    }

    @Test
    void usedInvitationCannotBeRedeemedAgain() {
        invitation.setUsed(true);
        when(magicLinkTokenRepository.findForRedemptionByTokenHash(SecurityUtils.hashToken(RAW_TOKEN)))
                .thenReturn(Optional.of(invitation));

        assertThrows(InvalidOperationException.class, () -> authService.redeemMagicLink(request()));
        verifyNoInteractions(userRepository, refreshTokenService);
    }

    @Test
    void expiredInvitationCannotBeRedeemed() {
        invitation.setExpiresAt(Instant.now().minusSeconds(1));
        when(magicLinkTokenRepository.findForRedemptionByTokenHash(SecurityUtils.hashToken(RAW_TOKEN)))
                .thenReturn(Optional.of(invitation));

        assertThrows(InvalidOperationException.class, () -> authService.redeemMagicLink(request()));
        verifyNoInteractions(userRepository, refreshTokenService);
    }

    @Test
    void studentInTheAssignedBatchCanAcceptSubRepAppointment() {
        invitation.setAssignedRole(Role.SUB_REP);
        User student = new User();
        student.setEmail("rep@campus.edu");
        student.setRole(Role.STUDENT);
        student.setFaculty(faculty);
        student.setBatch(batch);
        when(magicLinkTokenRepository.findForRedemptionByTokenHash(SecurityUtils.hashToken(RAW_TOKEN)))
                .thenReturn(Optional.of(invitation));
        when(userRepository.findWithOrganizationByEmailIgnoreCase("rep@campus.edu"))
                .thenReturn(Optional.of(student));
        when(userRepository.saveAndFlush(student)).thenReturn(student);
        when(refreshTokenService.createRefreshToken(student)).thenReturn(new RefreshToken());

        authService.redeemMagicLink(request());

        assertEquals(Role.SUB_REP, student.getRole());
        assertTrue(student.isEnabled());
    }

    @Test
    void existingAccountFromAnotherOrganizationCannotRedeemInvitation() {
        User existing = new User();
        existing.setEmail("rep@campus.edu");
        existing.setRole(Role.STUDENT);
        existing.setFaculty(new Faculty(UUID.randomUUID(), "Other Faculty"));
        existing.setBatch(new Batch(UUID.randomUUID(), "Other Batch", "2025", null));
        when(magicLinkTokenRepository.findForRedemptionByTokenHash(SecurityUtils.hashToken(RAW_TOKEN)))
                .thenReturn(Optional.of(invitation));
        when(userRepository.findWithOrganizationByEmailIgnoreCase("rep@campus.edu"))
                .thenReturn(Optional.of(existing));

        assertThrows(InvalidOperationException.class, () -> authService.redeemMagicLink(request()));
        verify(userRepository, never()).saveAndFlush(any(User.class));
        verifyNoInteractions(refreshTokenService);
    }

    private RedeemMagicLinkRequest request() {
        RedeemMagicLinkRequest request = new RedeemMagicLinkRequest();
        request.setToken(RAW_TOKEN);
        request.setFirstName("Rep");
        request.setPassword("test-password-123");
        request.setLastName("User");
        return request;
    }

    private User userArgument() {
        org.mockito.ArgumentCaptor<User> captor = org.mockito.ArgumentCaptor.forClass(User.class);
        verify(userRepository).saveAndFlush(captor.capture());
        return captor.getValue();
    }
}
