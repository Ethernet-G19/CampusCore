package com.campuscore.backend.dto;

import java.util.List;
import java.util.UUID;

public record BulkInviteStudentsResponse(
        UUID facultyId,
        UUID batchId,
        int totalRequested,
        int sentCount,
        int skippedCount,
        int failedCount,
        List<BulkInviteResultItemDto> results
) {
}
