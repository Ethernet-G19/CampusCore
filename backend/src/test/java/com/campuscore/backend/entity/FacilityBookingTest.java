package com.campuscore.backend.entity;

import com.campuscore.backend.dto.BookingResponseDto;
import com.campuscore.backend.dto.FacilityRequestDto;
import com.campuscore.backend.dto.FacilityResponseDto;
import com.campuscore.backend.enums.BookingStatus;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import jakarta.validation.ValidatorFactory;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;

class FacilityBookingTest {

    private static ValidatorFactory factory;
    private static Validator validator;
    private final Faculty faculty = new Faculty(UUID.randomUUID(), "Computing");
    private final Facility facility = new Facility("Study room", "Building A", null, 12, faculty);
    private final User requester = new User();
    private final Instant start = Instant.parse("2027-01-01T10:00:00Z");
    private final Instant end = start.plusSeconds(3600);

    @BeforeAll
    static void setup() {
        factory = Validation.buildDefaultValidatorFactory();
        validator = factory.getValidator();
    }

    @AfterAll
    static void close() {
        factory.close();
    }

    @Test
    void newRequestIsPendingAndInheritsFacilityScope() {
        FacilityBooking booking = new FacilityBooking(facility, requester, start, end, "Study group");
        assertEquals(BookingStatus.PENDING, booking.getStatus());
        assertSame(requester, booking.getRequester());
        assertSame(faculty, booking.getFacility().getFaculty());
        assertNull(booking.getReviewer());
        assertNull(booking.getReviewedAt());
        assertTrue(validator.validate(booking).isEmpty());
    }

    @Test
    void rejectsMissingRelationshipsAndNonpositiveRanges() {
        assertThrows(NullPointerException.class, () -> new FacilityBooking(null, requester, start, end, "Study"));
        assertThrows(NullPointerException.class, () -> new FacilityBooking(facility, null, start, end, "Study"));
        assertThrows(NullPointerException.class, () -> new FacilityBooking(facility, requester, null, end, "Study"));
        assertThrows(NullPointerException.class, () -> new FacilityBooking(facility, requester, start, null, "Study"));
        assertThrows(IllegalArgumentException.class, () -> new FacilityBooking(facility, requester, end, start, "Study"));
        assertThrows(IllegalArgumentException.class, () -> new FacilityBooking(facility, requester, start, start, "Study"));
    }

    @Test
    void rejectsUnscopedFacilitiesAndInvalidMetadata() {
        assertThrows(NullPointerException.class, () -> new Facility("Room", "A", null, 12, null));
        assertTrue(facility.isActive());
        assertTrue(validator.validate(facility).isEmpty());
        var invalid = new Facility(" ", " ", "x".repeat(2001), 0, faculty);
        assertEquals(Set.of("name", "location", "description", "capacity"), validator.validate(invalid).stream()
                .map(v -> v.getPropertyPath().toString()).collect(Collectors.toSet()));
        assertEquals(4, validator.validate(new FacilityRequestDto(" ", " ", null, null, null)).size());
        assertTrue(validator.validate(new FacilityRequestDto("Room", "A", null, -1, faculty.getId())).stream()
                .anyMatch(v -> v.getPropertyPath().toString().equals("capacity")));
    }

    @Test
    void lifecycleSuppliesServerTimestamp() {
        FacilityBooking booking = new FacilityBooking(facility, requester, start, end, "Study");
        Instant before = Instant.now();
        booking.onCreate();
        assertFalse(booking.getCreatedAt().isBefore(before));
        assertFalse(booking.getCreatedAt().isAfter(Instant.now()));
    }

    @Test
    void responseExposesScalarIdsWithoutAccountSecrets() {
        requester.setId(UUID.randomUUID());
        requester.setEmail("private@example.test");
        requester.setPassword("must-never-be-serialized");
        FacilityBooking booking = new FacilityBooking(facility, requester, start, end, "Study");
        BookingResponseDto response = BookingResponseDto.fromEntity(booking);
        assertEquals(requester.getId(), response.requesterId());
        assertEquals(faculty.getId(), response.facultyId());
        assertNull(response.reviewerId());
        ObjectMapper json = JsonMapper.builder().addModule(new JavaTimeModule()).build();
        String serialized = json.valueToTree(response).toString();
        assertFalse(serialized.contains(requester.getEmail()));
        assertFalse(serialized.contains(requester.getPassword()));
        assertFalse(serialized.contains("\"requester\":"));
        assertFalse(serialized.contains("\"reviewer\":"));
        assertFalse(serialized.contains("\"password\":"));
        assertEquals(faculty.getId(), FacilityResponseDto.fromEntity(facility).facultyId());
    }
}
