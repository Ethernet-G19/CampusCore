package com.campuscore.backend.service;

import com.campuscore.backend.repository.FacilityBookingRepository;
import org.springframework.stereotype.Component;
import java.util.UUID;

@Component
public class RepositoryApprovedBookingOverlapLookup implements ApprovedBookingOverlapLookup {
    private final FacilityBookingRepository bookings;
    public RepositoryApprovedBookingOverlapLookup(FacilityBookingRepository bookings) { this.bookings = bookings; }
    @Override
    public boolean existsApprovedOverlap(UUID facultyId, UUID facilityId, BookingTimeRange range) {
        return !bookings.findApprovedOverlaps(facilityId, facultyId, range.startTime(), range.endTime()).isEmpty();
    }
}
