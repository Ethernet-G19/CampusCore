package com.campuscore.backend.controller;

import com.campuscore.backend.dto.CalendarContextDto;
import com.campuscore.backend.dto.CalendarEventRequestDto;
import com.campuscore.backend.dto.CalendarEventResponseDto;
import com.campuscore.backend.service.CalendarService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/calendar")
public class CalendarController {

    private final CalendarService calendarService;

    public CalendarController(CalendarService calendarService) {
        this.calendarService = calendarService;
    }

    @GetMapping("/context")
    public ResponseEntity<CalendarContextDto> getContext(Authentication authentication) {
        return ResponseEntity.ok(calendarService.getCalendarContext(authentication.getName()));
    }

    @GetMapping("/events")
    public ResponseEntity<List<CalendarEventResponseDto>> getEvents(
            @RequestParam Instant from,
            @RequestParam Instant to,
            Authentication authentication
    ) {
        return ResponseEntity.ok(calendarService.getEvents(from, to, authentication.getName()));
    }

    @PostMapping("/events")
    public ResponseEntity<CalendarEventResponseDto> createEvent(
            @Valid @RequestBody CalendarEventRequestDto request,
            Authentication authentication
    ) {
        CalendarEventResponseDto created = calendarService.createEvent(request, authentication.getName());
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PutMapping("/events/{id}")
    public ResponseEntity<CalendarEventResponseDto> updateEvent(
            @PathVariable UUID id,
            @Valid @RequestBody CalendarEventRequestDto request,
            Authentication authentication
    ) {
        return ResponseEntity.ok(calendarService.updateEvent(id, request, authentication.getName()));
    }

    @DeleteMapping("/events/{id}")
    public ResponseEntity<Void> deleteEvent(
            @PathVariable UUID id,
            Authentication authentication
    ) {
        calendarService.deleteEvent(id, authentication.getName());
        return ResponseEntity.noContent().build();
    }
}