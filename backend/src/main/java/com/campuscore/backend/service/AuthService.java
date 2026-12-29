package com.campuscore.backend.service;

import com.campuscore.backend.dto.AuthTokenResponse;
import com.campuscore.backend.dto.LoginRequest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.authentication.BadCredentialsException;
import com.campuscore.backend.dto.RedeemMagicLinkRequest;
import com.campuscore.backend.entity.Batch;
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
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

@Service
public class AuthService {

    private final MagicLinkTokenRepository magicLinkTokenRepository;
    private final UserRepository userRepository;
    private final JwtService jwtService;
    private final RefreshTokenService refreshTokenService;

    private final PasswordEncoder passwordEncoder;

    public AuthService(MagicLinkTokenRepository magicLinkTokenRepository,
                       UserRepository userRepository,
                       JwtService jwtService,
                       RefreshTokenService refreshTokenService, PasswordEncoder passwordEncoder) {
        this.magicLinkTokenRepository = magicLinkTokenRepository;
        this.userRepository = userRepository;
        this.jwtService = jwtService;
        this.refreshTokenService = refreshTokenService;
        this.passwordEncoder = passwordEncoder;
    }

    @Transactional
    public AuthTokenResponse redeemMagicLink(RedeemMagicLinkRequest request) {
        String tokenHash = SecurityUtils.hashToken(request.getToken());
        magicLinkTokenRepository.findEmailByTokenHash(tokenHash)
                .ifPresent(magicLinkTokenRepository::lockInvitationEmail);
        MagicLinkToken invitation = magicLinkTokenRepository.findForRedemptionByTokenHash(tokenHash)
                .orElseThrow(() -> invalidInvitation());

        if (invitation.isUsed() || !invitation.getExpiresAt().isAfter(Instant.now())) {
            throw invalidInvitation();
        }

        User user = userRepository.findForRedemptionByEmailIgnoreCase(invitation.getEmail())
                .map(existing -> activateOrPromote(existing, invitation, request.getPassword()))
                .orElseGet(() -> createUser(request, invitation));
        user = userRepository.saveAndFlush(user);

        invitation.setUsed(true);
        magicLinkTokenRepository.save(invitation);

        RefreshToken refreshToken = refreshTokenService.createRefreshToken(user);
        return tokenResponse(user, refreshToken);
    }

    @Transactional
    public AuthTokenResponse login(LoginRequest request) {
        User user = userRepository.findWithOrganizationByEmailIgnoreCase(request.email().trim())
                .orElseThrow(() -> new BadCredentialsException("Invalid email or password"));
        if (!user.isEnabled() || !user.isAccountNonLocked() || !user.isAccountNonExpired()
                || !user.isCredentialsNonExpired() || !passwordMatches(request.password(), user.getPassword())) {
            throw new BadCredentialsException("Invalid email or password");
        }
        return tokenResponse(user, refreshTokenService.createRefreshToken(user));
    }

    private boolean passwordMatches(String raw, String hash) {
        if (raw == null || hash == null) return false;
        try { return passwordEncoder.matches(raw, hash); }
        catch (IllegalArgumentException ex) { return false; }
    }

    @Transactional
    public void logout(String rawRefreshToken) {
        refreshTokenService.revokeToken(rawRefreshToken);
    }

    @Transactional
    public AuthTokenResponse refresh(String rawRefreshToken) {
        RefreshToken refreshToken = refreshTokenService.rotateRefreshToken(rawRefreshToken);
        return tokenResponse(refreshToken.getUser(), refreshToken);
    }

    private User createUser(RedeemMagicLinkRequest request, MagicLinkToken invitation) {
        User user = new User();
        user.setEmail(invitation.getEmail());
        user.setFirstName(request.getFirstName());
        user.setLastName(request.getLastName());
        user.setRole(invitation.getAssignedRole());
        user.setFaculty(invitation.getFaculty());
        user.setBatch(invitation.getBatch());
        if (invitation.getBatch() != null) {
            user.setDegree(invitation.getBatch().getDegree());
        }
        user.setPassword(passwordEncoder.encode(request.getPassword()));
        user.setActivated(true);
        return user;
    }

    private User activateOrPromote(User user, MagicLinkToken invitation, String password) {
        Role invitedRole = invitation.getAssignedRole();
        boolean sameOrganization = Objects.equals(idOf(user.getFaculty()), idOf(invitation.getFaculty()))
                && Objects.equals(idOf(user.getBatch()), idOf(invitation.getBatch()));
        boolean promotionFromStudent = invitedRole == Role.SUB_REP
                && user.getRole() == Role.STUDENT
                && user.getBatch() != null
                && invitation.getBatch() != null
                && user.getBatch().getId().equals(invitation.getBatch().getId())
                && Objects.equals(idOf(user.getFaculty()), idOf(invitation.getFaculty()));

        if (!sameOrganization && !promotionFromStudent) {
            throw new InvalidOperationException("An account already exists for this email with a different role or organization.");
        }
        if (user.getRole() != invitedRole && !promotionFromStudent) {
            throw new InvalidOperationException("The existing account cannot be assigned the invited role.");
        }

        // Invitation-based role changes are not password-reset credentials.
        if (user.getPassword() == null) {
            if (user.isEnabled()) throw new InvalidOperationException("Existing account requires password recovery.");
            user.setPassword(passwordEncoder.encode(password));
        } else if (!passwordMatches(password, user.getPassword())) {
            throw new BadCredentialsException("Invalid email or password");
        }

        user.setRole(invitedRole);
        user.setFaculty(invitation.getFaculty());
        user.setBatch(invitation.getBatch());
        if (invitation.getBatch() != null) {
            user.setDegree(invitation.getBatch().getDegree());
        }
        user.setActivated(true);
        return user;
    }

    private AuthTokenResponse tokenResponse(User user, RefreshToken refreshToken) {
        return new AuthTokenResponse(jwtService.generateToken(user), refreshToken.getRawToken(), "Bearer",
                refreshToken.getExpiryDate() == null ? null : refreshToken.getExpiryDate().getEpochSecond());
    }

    private UUID idOf(Faculty faculty) {
        return faculty != null ? faculty.getId() : null;
    }

    private UUID idOf(Batch batch) {
        return batch != null ? batch.getId() : null;
    }

    private InvalidOperationException invalidInvitation() {
        return new InvalidOperationException("Magic link is invalid, expired, or already used.");
    }
}
