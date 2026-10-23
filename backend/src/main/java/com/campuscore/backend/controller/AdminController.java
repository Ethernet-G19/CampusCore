package com.campuscore.backend.controller;

import com.campuscore.backend.dto.AppointRepRequest;
import com.campuscore.backend.service.MagicLinkService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/v1/admin")
public class AdminController {

    private final MagicLinkService magicLinkService;

    public AdminController(MagicLinkService magicLinkService) {
        this.magicLinkService = magicLinkService;
    }

    /**
     * Appoints a MAIN_REP or SUB_REP by sending a single-use 48-hour magic link to the given email.
     * Restricted to SYSTEM_ADMIN and FACULTY_ADMIN roles.
     */
    @PostMapping("/appoint-rep")
    @PreAuthorize("hasAnyRole('SYSTEM_ADMIN', 'FACULTY_ADMIN')")
    public ResponseEntity<Map<String, String>> appointRep(
            @Valid @RequestBody AppointRepRequest request) {
        magicLinkService.generateAndSendMagicLink(request);
        return ResponseEntity.ok(Map.of(
                "status", "success",
                "message", "Onboarding invitation sent to " + request.getEmail()
        ));
    }
}
