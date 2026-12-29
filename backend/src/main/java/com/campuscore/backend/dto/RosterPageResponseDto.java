package com.campuscore.backend.dto;

import java.util.List;

public record RosterPageResponseDto(
        List<RosterMemberDto> items,
        int page,
        int size,
        long totalElements,
        int totalPages,
        boolean hasNext,
        boolean hasPrevious
) {
}
