package com.campuscore.backend.exception;

@org.springframework.web.bind.annotation.ResponseStatus(org.springframework.http.HttpStatus.BAD_REQUEST)
public class RosterValidationException extends IllegalArgumentException {
    public RosterValidationException(String message) { super(message); }
}
