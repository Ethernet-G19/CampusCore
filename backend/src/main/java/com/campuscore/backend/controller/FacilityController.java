package com.campuscore.backend.controller;

import com.campuscore.backend.dto.FacilityAvailabilityDto;
import com.campuscore.backend.dto.FacilityRequestDto;
import com.campuscore.backend.dto.FacilityResponseDto;
import com.campuscore.backend.dto.FacilityUpdateDto;
import com.campuscore.backend.service.FacilityService;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/facilities")
public class FacilityController {
    private final FacilityService facilities;
    public FacilityController(FacilityService facilities) { this.facilities = facilities; }
    @GetMapping
    public List<FacilityResponseDto> catalogue(Principal actor) { return facilities.catalogue(actor.getName()); }
    @PostMapping
    public ResponseEntity<FacilityResponseDto> create(@Valid @RequestBody FacilityRequestDto request, Principal actor) {
        return ResponseEntity.status(HttpStatus.CREATED).body(facilities.create(request, actor.getName()));
    }
    @PatchMapping("/{id}")
    public FacilityResponseDto update(@PathVariable UUID id, @Valid @RequestBody FacilityUpdateDto request, Principal actor) {
        return facilities.update(id, request, actor.getName());
    }
    @GetMapping("/{id}/availability")
    public FacilityAvailabilityDto availability(@PathVariable UUID id,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestParam(defaultValue = "UTC") String zone, Principal actor) {
        return facilities.availability(id, date, zone, actor.getName());
    }
}
