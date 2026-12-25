package com.campuscore.backend.dto;

import java.time.Instant;

public record SlotMatcherConsentDto(
        boolean consented,
        Instant updatedAt
) {
}
