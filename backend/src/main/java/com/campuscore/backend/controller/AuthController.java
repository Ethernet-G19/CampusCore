package com.campuscore.backend.controller;

import com.campuscore.backend.dto.AuthTokenResponse;
import com.campuscore.backend.dto.LoginRequest;
import com.campuscore.backend.dto.RedeemMagicLinkRequest;
import com.campuscore.backend.dto.RefreshTokenRequest;
import com.campuscore.backend.service.AuthService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @PostMapping("/login")
    public ResponseEntity<AuthTokenResponse> login(@Valid @RequestBody LoginRequest request) {
        return ResponseEntity.ok(authService.login(request));
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(@Valid @RequestBody RefreshTokenRequest request) {
        authService.logout(request.getRefreshToken());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/magic-link/redeem")
    public ResponseEntity<AuthTokenResponse> redeemMagicLink(
            @Valid @RequestBody RedeemMagicLinkRequest request) {
        return ResponseEntity.ok(authService.redeemMagicLink(request));
    }

    @PostMapping("/refresh")
    public ResponseEntity<AuthTokenResponse> refresh(
            @Valid @RequestBody RefreshTokenRequest request) {
        return ResponseEntity.ok(authService.refresh(request.getRefreshToken()));
    }
}
