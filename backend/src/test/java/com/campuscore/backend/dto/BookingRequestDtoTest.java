package com.campuscore.backend.dto;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import jakarta.validation.ValidatorFactory;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;

class BookingRequestDtoTest {

    private static final Instant NOW = Instant.parse("2026-11-26T10:00:00Z");
    private static final UUID FACILITY_ID = UUID.randomUUID();
    private static ValidatorFactory factory;
    private static Validator validator;
    private final ObjectMapper json = JsonMapper.builder().addModule(new JavaTimeModule())
            .disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES).build();

    @BeforeAll
    static void setup() {
        factory = Validation.byDefaultProvider().configure()
                .clockProvider(() -> Clock.fixed(NOW, ZoneOffset.UTC)).buildValidatorFactory();
        validator = factory.getValidator();
    }

    @AfterAll
    static void close() {
        factory.close();
    }

    @Test
    void acceptsStrictlyFutureRange() {
        assertTrue(validator.validate(request(NOW.plusSeconds(60), NOW.plusSeconds(3600))).isEmpty());
    }

    @ParameterizedTest
    @CsvSource({"-60,3600,startTime", "0,3600,startTime", "-3600,-60,startTime",
            "3600,3600,timeRangeValid", "3600,60,timeRangeValid"})
    void rejectsPastPresentEqualAndReversedTimes(long startOffset, long endOffset, String field) {
        assertTrue(violations(request(NOW.plusSeconds(startOffset), NOW.plusSeconds(endOffset))).contains(field));
    }

    @Test
    void requiresAllInputAndNonblankBoundedPurpose() {
        assertEquals(Set.of("facilityId", "startTime", "endTime", "purpose"),
                violations(new BookingRequestDto(null, null, null, " ")));
        assertTrue(violations(new BookingRequestDto(FACILITY_ID, NOW.plusSeconds(60),
                NOW.plusSeconds(3600), "x".repeat(2001))).contains("purpose"));
    }

    @Test
    void offsetTimestampsCompareByInstantAcrossLocalMidnight() throws Exception {
        BookingRequestDto request = json.readValue("""
                {"facilityId":"%s", "startTime":"2026-11-27T00:00:00+05:30",
                 "endTime":"2026-11-26T19:30:00Z", "purpose":"Study group"}
                """.formatted(FACILITY_ID), BookingRequestDto.class);
        assertEquals(Instant.parse("2026-11-26T18:30:00Z"), request.startTime());
        assertTrue(validator.validate(request).isEmpty());
    }

    @Test
    void equalInstantsWithDifferentOffsetsAreNotPositiveRanges() throws Exception {
        BookingRequestDto request = json.readValue("""
                {"facilityId":"%s", "startTime":"2026-11-27T00:00:00+05:30",
                 "endTime":"2026-11-26T18:30:00Z", "purpose":"Study group"}
                """.formatted(FACILITY_ID), BookingRequestDto.class);
        assertEquals(Set.of("timeRangeValid"), violations(request));
    }

    @Test
    void spoofedIdentityAndWorkflowFieldsCannotEnterRequestContract() throws Exception {
        BookingRequestDto request = json.readValue("""
                {"facilityId":"%s", "startTime":"2026-11-27T10:00:00Z",
                 "endTime":"2026-11-27T11:00:00Z", "purpose":"Study group",
                 "requesterId":"%s", "reviewerId":"%s", "facultyId":"%s",
                 "status":"APPROVED", "createdAt":"2000-01-01T00:00:00Z"}
                """.formatted(FACILITY_ID, UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID()),
                BookingRequestDto.class);
        var output = json.valueToTree(request);
        assertEquals(4, output.size());
        assertTrue(output.has("facilityId"));
        assertFalse(output.has("status"));
        assertFalse(output.has("requesterId"));
        assertFalse(output.has("reviewerId"));
        assertFalse(output.has("facultyId"));
        assertFalse(output.has("createdAt"));
        assertFalse(output.has("timeRangeValid"));
    }

    private BookingRequestDto request(Instant start, Instant end) {
        return new BookingRequestDto(FACILITY_ID, start, end, "Study group");
    }

    private Set<String> violations(BookingRequestDto request) {
        return validator.validate(request).stream().map(v -> v.getPropertyPath().toString())
                .collect(Collectors.toSet());
    }
}
