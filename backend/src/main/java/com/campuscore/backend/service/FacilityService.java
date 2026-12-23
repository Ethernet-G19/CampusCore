package com.campuscore.backend.service;

import com.campuscore.backend.dto.FacilityAvailabilityDto;
import com.campuscore.backend.dto.FacilityRequestDto;
import com.campuscore.backend.dto.FacilityResponseDto;
import com.campuscore.backend.dto.FacilityUpdateDto;
import com.campuscore.backend.entity.Facility;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.exception.BookingValidationException;
import com.campuscore.backend.exception.ResourceNotFoundException;
import com.campuscore.backend.repository.FacilityBookingRepository;
import com.campuscore.backend.repository.FacilityRepository;
import com.campuscore.backend.repository.FacultyRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;

@Service
@Transactional
public class FacilityService {
    private final FacilityRepository facilities;
    private final FacultyRepository faculties;
    private final FacilityBookingRepository bookings;
    private final BookingAccessPolicy access;
    private final BookingInputValidator input;

    public FacilityService(FacilityRepository facilities, FacultyRepository faculties,
                           FacilityBookingRepository bookings, BookingAccessPolicy access, BookingInputValidator input) {
        this.facilities = facilities;
        this.faculties = faculties;
        this.bookings = bookings;
        this.access = access;
        this.input = input;
    }

    @Transactional(readOnly = true)
    public List<FacilityResponseDto> catalogue(String email) {
        User actor = access.actor(email);
        List<Facility> result;
        if (access.isGlobal(actor)) result = facilities.findAllByOrderByNameAscIdAsc();
        else if (access.isManager(actor)) result = facilities.findByFaculty_IdOrderByNameAscIdAsc(access.facultyId(actor));
        else result = facilities.findByFaculty_IdAndActiveTrueOrderByNameAscIdAsc(access.facultyId(actor));
        return result.stream().map(FacilityResponseDto::fromEntity).toList();
    }

    public FacilityResponseDto create(FacilityRequestDto request, String email) {
        User actor = access.actor(email);
        access.requireManager(actor);
        input.validate(request);
        access.requireFaculty(actor, request.facultyId());
        Faculty faculty = faculties.findById(request.facultyId())
                .orElseThrow(() -> new ResourceNotFoundException("Faculty was not found"));
        Facility facility = new Facility(request.name().trim(), request.location().trim(),
                request.description() == null ? null : request.description().trim(), request.capacity(), faculty);
        return FacilityResponseDto.fromEntity(facilities.saveAndFlush(facility));
    }

    public FacilityResponseDto update(UUID id, FacilityUpdateDto request, String email) {
        User actor = access.actor(email);
        access.requireManager(actor);
        input.validate(request);
        Facility facility = lockAccessible(id, actor);
        if (request.name() != null) facility.setName(request.name().trim());
        if (request.location() != null) facility.setLocation(request.location().trim());
        if (request.description() != null) facility.setDescription(request.description().trim());
        if (request.capacity() != null) facility.setCapacity(request.capacity());
        if (request.active() != null) facility.setActive(request.active());
        return FacilityResponseDto.fromEntity(facilities.saveAndFlush(facility));
    }

    @Transactional(readOnly = true)
    public FacilityAvailabilityDto availability(UUID id, LocalDate date, String zone, String email) {
        User actor = access.actor(email);
        Facility facility = accessible(id, actor);
        if (date == null || zone == null) throw new BookingValidationException("Date and time zone are required");
        try {
            ZoneId zoneId = ZoneId.of(zone);
            Instant start = date.atStartOfDay(zoneId).toInstant();
            Instant end = date.plusDays(1).atStartOfDay(zoneId).toInstant();
            if (!start.isBefore(end)) throw new BookingValidationException("Selected date has no valid time in this zone");
            List<BookingTimeRange> busy = bookings.findApprovedOverlaps(id, facility.getFaculty().getId(), start, end)
                    .stream().map(b -> new BookingTimeRange(b.getStartTime().isBefore(start) ? start : b.getStartTime(),
                            b.getEndTime().isAfter(end) ? end : b.getEndTime())).toList();
            return new FacilityAvailabilityDto(id, date, zoneId.getId(), busy);
        } catch (DateTimeException | ArithmeticException ex) {
            throw new BookingValidationException("Provide a valid date and IANA time zone");
        }
    }

    @Transactional(readOnly = true)
    public Facility accessible(UUID id, User actor) {
        return (access.isGlobal(actor) ? facilities.findById(id)
                : facilities.findByIdAndFaculty_Id(id, access.facultyId(actor)))
                .orElseThrow(() -> new ResourceNotFoundException("Facility was not found"));
    }

    /** All facility/booking writes use this lock first, then any booking lock. */
    public Facility lockAccessible(UUID id, User actor) {
        return (access.isGlobal(actor) ? facilities.findForUpdate(id)
                : facilities.findForUpdate(id, access.facultyId(actor)))
                .orElseThrow(() -> new ResourceNotFoundException("Facility was not found"));
    }
}
