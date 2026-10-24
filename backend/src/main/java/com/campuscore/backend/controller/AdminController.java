package com.campuscore.backend.controller;

import com.campuscore.backend.dto.AppointRepRequest;
import com.campuscore.backend.service.MagicLinkService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.security.Principal;

@RestController
@RequestMapping("/api/v1/admin")
public class AdminController {

    private final MagicLinkService magicLinkService;

    public AdminController(MagicLinkService magicLinkService) {
        this.magicLinkService = magicLinkService;
    }

    @PostMapping("/appoint-rep")
    @PreAuthorize("hasAnyRole('FACULTY_ADMIN', 'MAIN_REP')")
    public ResponseEntity<Map<String, String>> appointRep(
            @Valid @RequestBody AppointRepRequest request,
            Principal actor) {
        magicLinkService.generateAndSendMagicLink(request, actor.getName());
        return invitationSent(request);
    }

    @PostMapping("/appoint-faculty-admin")
    @PreAuthorize("hasRole('SYSTEM_ADMIN')")
    public ResponseEntity<Map<String, String>> appointFacultyAdmin(
            @Valid @RequestBody AppointRepRequest request,
            Principal actor) {
        magicLinkService.generateAndSendFacultyAdminInvitation(request, actor.getName());
        return invitationSent(request);
    }

    @PostMapping("/invite-student")
    @PreAuthorize("hasRole('MAIN_REP')")
    public ResponseEntity<Map<String, String>> inviteStudent(
            @Valid @RequestBody AppointRepRequest request,
            Principal actor) {
        magicLinkService.generateAndSendStudentInvitation(request, actor.getName());
        return invitationSent(request);
    }

    private ResponseEntity<Map<String, String>> invitationSent(AppointRepRequest request) {
        return ResponseEntity.ok(Map.of(
                "status", "success",
                "message", "Onboarding invitation sent to " + request.getEmail()
        ));
    }
}
