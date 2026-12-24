package com.campuscore.backend.exception;

import com.campuscore.backend.controller.BookingController;
import com.campuscore.backend.controller.FacilityController;
import com.campuscore.backend.dto.ErrorResponseDto;
import org.hibernate.exception.ConstraintViolationException;
import org.postgresql.util.PSQLException;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

@Order(Ordered.HIGHEST_PRECEDENCE)
@RestControllerAdvice(assignableTypes = {BookingController.class, FacilityController.class})
public class BookingExceptionHandler {
    @ExceptionHandler(org.springframework.web.HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<ErrorResponseDto> unsupportedMediaType() {
        return ResponseEntity.status(415).body(new ErrorResponseDto(415, "Unsupported Media Type", "Use an application/json request body"));
    }
    @ExceptionHandler({MissingServletRequestParameterException.class, MethodArgumentTypeMismatchException.class})
    public ResponseEntity<ErrorResponseDto> invalidParameters(Exception ex) {
        return ResponseEntity.badRequest().body(new ErrorResponseDto(400, "Bad Request", "Provide valid path and query parameters"));
    }

    @ExceptionHandler(BookingValidationException.class)
    public ResponseEntity<ErrorResponseDto> validation(BookingValidationException ex) {
        return ResponseEntity.badRequest().body(new ErrorResponseDto(400, "Bad Request", ex.getMessage()));
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ErrorResponseDto> integrity(DataIntegrityViolationException ex) {
        // A foreign key, unrelated check, or unavailable database is not a booking overlap.
        for (Throwable cause = ex; cause != null; cause = cause.getCause()) {
            if (cause instanceof ConstraintViolationException constraint
                    && "ex_facility_bookings_approved_overlap".equals(constraint.getConstraintName())
                    && "23P01".equals(constraint.getSQLState())) {
                return ResponseEntity.status(409).body(new ErrorResponseDto(409, "Conflict",
                        "The facility already has an approved booking in this time range"));
            }
            // Hibernate 6 can omit the name for 23P01. Read PostgreSQL's structured field instead.
            if (cause instanceof PSQLException postgres && "23P01".equals(postgres.getSQLState())
                    && postgres.getServerErrorMessage() != null
                    && "ex_facility_bookings_approved_overlap".equals(postgres.getServerErrorMessage().getConstraint())) {
                return ResponseEntity.status(409).body(new ErrorResponseDto(409, "Conflict",
                        "The facility already has an approved booking in this time range"));
            }
        }
        return ResponseEntity.internalServerError().body(new ErrorResponseDto(500, "Internal Server Error",
                "The booking operation could not be completed"));
    }
}
