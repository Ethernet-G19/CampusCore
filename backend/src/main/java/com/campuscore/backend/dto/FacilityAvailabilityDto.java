package com.campuscore.backend.dto;

import com.campuscore.backend.service.BookingTimeRange;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Busy ranges are clipped to the selected day; no booking purpose or account details are disclosed. */
public record FacilityAvailabilityDto(UUID facilityId, LocalDate date, String zone,
                                       List<BookingTimeRange> busyRanges) {
}
