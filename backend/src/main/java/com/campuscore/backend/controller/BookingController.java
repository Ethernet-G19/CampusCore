package com.campuscore.backend.controller;

import com.campuscore.backend.dto.BookingRequestDto;
import com.campuscore.backend.dto.BookingResponseDto;
import com.campuscore.backend.service.BookingService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/bookings")
public class BookingController {
    private final BookingService bookings;
    public BookingController(BookingService bookings) { this.bookings = bookings; }
    @PostMapping
    public ResponseEntity<BookingResponseDto> request(@Valid @RequestBody BookingRequestDto request, Principal actor) {
        return ResponseEntity.status(HttpStatus.CREATED).body(bookings.request(request, actor.getName()));
    }
    @GetMapping("/me")
    public List<BookingResponseDto> mine(Principal actor) { return bookings.mine(actor.getName()); }
    @GetMapping("/pending")
    public List<BookingResponseDto> pending(Principal actor) { return bookings.pending(actor.getName()); }
    @PatchMapping("/{id}/cancel")
    public BookingResponseDto cancel(@PathVariable UUID id, Principal actor) { return bookings.cancel(id, actor.getName()); }
    @PatchMapping("/{id}/approve")
    public BookingResponseDto approve(@PathVariable UUID id, Principal actor) { return bookings.approve(id, actor.getName()); }
    @PatchMapping("/{id}/reject")
    public BookingResponseDto reject(@PathVariable UUID id, Principal actor) { return bookings.reject(id, actor.getName()); }
}
