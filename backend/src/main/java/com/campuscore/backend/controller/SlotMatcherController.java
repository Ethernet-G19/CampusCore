package com.campuscore.backend.controller;

import com.campuscore.backend.dto.BusySlotRequestDto;
import com.campuscore.backend.dto.BusySlotResponseDto;
import com.campuscore.backend.dto.SlotMatchRequestDto;
import com.campuscore.backend.dto.SlotMatchResponseDto;
import com.campuscore.backend.dto.SlotMatcherConsentDto;
import com.campuscore.backend.dto.SlotMatcherConsentRequestDto;
import com.campuscore.backend.service.SlotMatcherService;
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
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/slot-matcher")
public class SlotMatcherController {

    private final SlotMatcherService slotMatcherService;

    public SlotMatcherController(SlotMatcherService slotMatcherService) {
        this.slotMatcherService = slotMatcherService;
    }

    @GetMapping("/consent")
    public ResponseEntity<SlotMatcherConsentDto> getMyConsent(Authentication authentication) {
        return ResponseEntity.ok(slotMatcherService.getMyConsent(authentication.getName()));
    }

    @PutMapping("/consent")
    public ResponseEntity<SlotMatcherConsentDto> updateMyConsent(
            @Valid @RequestBody SlotMatcherConsentRequestDto request,
            Authentication authentication
    ) {
        return ResponseEntity.ok(slotMatcherService.updateMyConsent(
                Boolean.TRUE.equals(request.getConsented()),
                authentication.getName()));
    }

    @GetMapping("/my-slots")
    public ResponseEntity<List<BusySlotResponseDto>> getMySlots(Authentication authentication) {
        return ResponseEntity.ok(slotMatcherService.getMySlots(authentication.getName()));
    }

    @PostMapping("/my-slots")
    public ResponseEntity<BusySlotResponseDto> createMySlot(
            @Valid @RequestBody BusySlotRequestDto request,
            Authentication authentication
    ) {
        BusySlotResponseDto created = slotMatcherService.createMySlot(request, authentication.getName());
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @DeleteMapping("/my-slots/{id}")
    public ResponseEntity<Void> deleteMySlot(
            @PathVariable UUID id,
            Authentication authentication
    ) {
        slotMatcherService.deleteMySlot(id, authentication.getName());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/search")
    public ResponseEntity<SlotMatchResponseDto> searchFreeSlots(
            @Valid @RequestBody SlotMatchRequestDto request,
            Authentication authentication
    ) {
        return ResponseEntity.ok(slotMatcherService.searchFreeSlots(request, authentication.getName()));
    }
}