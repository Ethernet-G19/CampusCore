package com.campuscore.backend.dto;

public record BulkInviteResultItemDto(
        int row,
        String email,
        BulkInviteItemStatus status,
        String message
) {
}
