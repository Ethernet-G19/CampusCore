package com.campuscore.backend.dto;

public record AuthTokenResponse(String accessToken, String refreshToken, String tokenType) {
}
