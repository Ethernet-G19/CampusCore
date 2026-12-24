package com.campuscore.backend.exception;

import org.hibernate.exception.ConstraintViolationException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.dao.DataIntegrityViolationException;
import org.postgresql.util.PSQLException;
import org.postgresql.util.ServerErrorMessage;
import java.sql.SQLException;
import static org.junit.jupiter.api.Assertions.*;

class BookingExceptionHandlerTest {
    @Test
    void unsupportedMediaTypeReturns415() throws Exception {
        var mvc = org.springframework.test.web.servlet.setup.MockMvcBuilders
                .standaloneSetup(new com.campuscore.backend.controller.BookingController(null))
                .setControllerAdvice(new BookingExceptionHandler(), new GlobalExceptionHandler()).build();
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/bookings")
                        .contentType(org.springframework.http.MediaType.TEXT_PLAIN).content("not JSON"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isUnsupportedMediaType());
    }
    private final BookingExceptionHandler handler = new BookingExceptionHandler();
    @Test
    void genuineNamedExclusionFailureIsSafe409() {
        var response = handler.integrity(failure("23P01", "ex_facility_bookings_approved_overlap"));
        assertEquals(409, response.getStatusCode().value());
        assertEquals("The facility already has an approved booking in this time range", response.getBody().getMessage());
        assertFalse(response.getBody().getMessage().contains("PRIVATE SQL"));
    }
    @ParameterizedTest
    @CsvSource({"23503,ex_facility_bookings_approved_overlap", "23514,ck_facility_booking_range",
            "23505,unrelated_unique", "23P01,other_exclusion"})
    void unrelatedIntegrityFailuresAreNotMislabelledAsBookingConflicts(String state, String constraint) {
        var response = handler.integrity(failure(state, constraint));
        assertEquals(500, response.getStatusCode().value());
        assertEquals("The booking operation could not be completed", response.getBody().getMessage());
    }
    @Test
    void unknownFailureDoesNotLeakItsMessage() {
        var response = handler.integrity(new DataIntegrityViolationException("PRIVATE SQL and internal detail"));
        assertEquals(500, response.getStatusCode().value());
        assertFalse(response.getBody().getMessage().contains("PRIVATE"));
    }
    @Test
    void structuredPostgresMetadataWorksWhenHibernateOmitsName() {
        var postgres = new PSQLException(new ServerErrorMessage("SERROR\u0000C23P01\u0000MPRIVATE SQL\u0000nex_facility_bookings_approved_overlap\u0000\u0000"));
        var failure = new DataIntegrityViolationException("PRIVATE SQL", new ConstraintViolationException("PRIVATE SQL", postgres, null));
        assertEquals(409, handler.integrity(failure).getStatusCode().value());
    }
    @Test
    void anotherPostgresExclusionConstraintIsNotLabelledAsBookingOverlap() {
        var postgres = new PSQLException(new ServerErrorMessage("SERROR\u0000C23P01\u0000MPRIVATE SQL\u0000nother_exclusion\u0000\u0000"));
        assertEquals(500, handler.integrity(new DataIntegrityViolationException("PRIVATE SQL", postgres)).getStatusCode().value());
    }
    private DataIntegrityViolationException failure(String state, String constraint) {
        return new DataIntegrityViolationException("PRIVATE SQL", new ConstraintViolationException("PRIVATE SQL",
                new SQLException("PRIVATE SQL", state), "PRIVATE SQL", constraint));
    }
}
