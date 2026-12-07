package com.campuscore.backend.service;

import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.repository.UserRepository;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

import java.util.UUID;

@Service
public class BookingAccessPolicy {
    private final UserRepository users;

    public BookingAccessPolicy(UserRepository users) { this.users = users; }

    public User actor(String email) {
        if (email == null || email.isBlank()) throw new BadCredentialsException("Authentication required");
        User actor = users.findWithOrganizationByEmailIgnoreCase(email)
                .orElseThrow(() -> new BadCredentialsException("Authentication required"));
        if (!actor.isEnabled() || actor.getId() == null || actor.getRole() == null) {
            throw new BadCredentialsException("Authentication required");
        }
        return actor;
    }

    public boolean isGlobal(User actor) { return actor.getRole() == Role.SYSTEM_ADMIN; }

    public boolean isManager(User actor) {
        return isGlobal(actor) || actor.getRole() == Role.FACULTY_ADMIN;
    }

    public void requireManager(User actor) {
        if (!isManager(actor)) throw new AccessDeniedException("Only administrators may manage facilities or review bookings");
        if (!isGlobal(actor)) facultyId(actor);
    }

    public UUID facultyId(User actor) {
        if (actor.getFaculty() == null || actor.getFaculty().getId() == null) {
            throw new AccessDeniedException("Your account is not assigned to a faculty");
        }
        return actor.getFaculty().getId();
    }

    public void requireFaculty(User actor, UUID facultyId) {
        if (!isGlobal(actor) && !facultyId(actor).equals(facultyId)) {
            throw new AccessDeniedException("You cannot access facilities or bookings outside your faculty");
        }
    }
}
