package com.campuscore.backend.controller;

import com.campuscore.backend.dto.ActivationStatus;
import com.campuscore.backend.dto.AppointRepRequest;
import com.campuscore.backend.dto.BulkInviteStudentsRequest;
import com.campuscore.backend.dto.BulkInviteStudentsResponse;
import com.campuscore.backend.dto.PendingInvitationActionRequest;
import com.campuscore.backend.dto.RosterMemberDto;
import com.campuscore.backend.dto.RosterPageResponseDto;
import com.campuscore.backend.dto.SubRepStatusResponseDto;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.service.MagicLinkService;
import com.campuscore.backend.service.RosterAndRepService;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin")
public class AdminController {

    private final MagicLinkService magicLinkService;
    private final RosterAndRepService rosterAndRepService;

    @Autowired
    public AdminController(MagicLinkService magicLinkService,
                           RosterAndRepService rosterAndRepService) {
        this.magicLinkService = magicLinkService;
        this.rosterAndRepService = rosterAndRepService;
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

    @PostMapping({"/invite-students/bulk", "/magic-links/bulk"})
    @PreAuthorize("hasAnyRole('SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP')")
    public ResponseEntity<BulkInviteStudentsResponse> bulkInviteStudents(
            @Valid @RequestBody BulkInviteStudentsRequest request,
            Principal actor) {
        return ResponseEntity.ok(magicLinkService.bulkInviteStudents(request, actor.getName()));
    }

    @PostMapping("/invitations/resend")
    @PreAuthorize("hasAnyRole('SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP')")
    public ResponseEntity<Map<String, String>> resendPendingInvitation(
            @Valid @RequestBody PendingInvitationActionRequest request,
            Principal actor) {
        magicLinkService.resendPendingInvitation(request.getEmail(), actor.getName());
        return ResponseEntity.ok(Map.of("status", "success", "message", "Invitation resent."));
    }

    @PostMapping("/invitations/cancel")
    @PreAuthorize("hasAnyRole('SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP')")
    public ResponseEntity<Map<String, String>> cancelPendingInvitation(
            @Valid @RequestBody PendingInvitationActionRequest request,
            Principal actor) {
        magicLinkService.cancelPendingInvitation(request.getEmail(), actor.getName());
        return ResponseEntity.ok(Map.of("status", "success", "message", "Invitation cancelled."));
    }

    @GetMapping("/roster")
    @PreAuthorize("hasAnyRole('SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP')")
    public ResponseEntity<RosterPageResponseDto> getRoster(
            @RequestParam(required = false) UUID facultyId,
            @RequestParam(required = false) UUID degreeId,
            @RequestParam(required = false) UUID batchId,
            @RequestParam(required = false) ActivationStatus status,
            @RequestParam(required = false) Role role,
            @RequestParam(defaultValue = "") String search,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam org.springframework.util.MultiValueMap<String, String> parameters,
            Principal actor) {
        if (parameters.values().stream().anyMatch(values -> values.size() != 1)) {
            throw new com.campuscore.backend.exception.RosterValidationException("Repeated roster parameters are not allowed.");
        }
        return ResponseEntity.ok(rosterAndRepService.getRoster(
                facultyId, degreeId, batchId, status, role, search, page, size, actor.getName()));
    }

    public record SubRepUpdate(Role role) {}

    @PatchMapping("/users/{userId}/sub-rep")
    @PreAuthorize("hasAnyRole('SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP')")
    public ResponseEntity<SubRepStatusResponseDto> updateSubRep(
            @PathVariable UUID userId, @RequestBody SubRepUpdate request, Principal actor) {
        if (request.role() == Role.SUB_REP) {
            return ResponseEntity.ok(rosterAndRepService.promoteToSubRep(userId, actor.getName()));
        }
        if (request.role() == Role.STUDENT) {
            return ResponseEntity.ok(rosterAndRepService.demoteFromSubRep(userId, actor.getName()));
        }
        throw new com.campuscore.backend.exception.RosterValidationException("Role must be STUDENT or SUB_REP.");
    }

    @PostMapping("/users/{userId}/promote-sub-rep")
    @PreAuthorize("hasAnyRole('SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP')")
    public ResponseEntity<SubRepStatusResponseDto> promoteToSubRep(
            @PathVariable UUID userId,
            Principal actor) {
        return ResponseEntity.ok(rosterAndRepService.promoteToSubRep(userId, actor.getName()));
    }

    @PostMapping("/users/{userId}/demote-sub-rep")
    @PreAuthorize("hasAnyRole('SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP')")
    public ResponseEntity<SubRepStatusResponseDto> demoteFromSubRep(
            @PathVariable UUID userId,
            Principal actor) {
        return ResponseEntity.ok(rosterAndRepService.demoteFromSubRep(userId, actor.getName()));
    }

    private ResponseEntity<Map<String, String>> invitationSent(AppointRepRequest request) {
        return ResponseEntity.ok(Map.of(
                "status", "success",
                "message", "Onboarding invitation sent to " + request.getEmail()
        ));
    }
}
