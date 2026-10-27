package com.campuscore.backend.dto;

public record AuthTokenResponse(String accessToken, String refreshToken, String tokenType,
                                Long refreshTokenExpiresAt) {
    @Override public String toString() { return "AuthTokenResponse[tokens=redacted]"; }

    public AuthTokenResponse(String accessToken, String refreshToken, String tokenType) {
        this(accessToken, refreshToken, tokenType, null);
    }
}
