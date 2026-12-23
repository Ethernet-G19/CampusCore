package com.campuscore.backend.service;

import com.campuscore.backend.exception.BookingValidationException;
import jakarta.validation.Validator;
import org.springframework.stereotype.Component;

@Component
public class BookingInputValidator {
    private final Validator validator;
    public BookingInputValidator(Validator validator) { this.validator = validator; }
    public void validate(Object request) {
        if (request == null || !validator.validate(request).isEmpty()) {
            throw new BookingValidationException("Provide valid facility or booking fields");
        }
    }
}
