package com.campuscore.backend.service;

import com.campuscore.backend.dto.CurrentSessionDto;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.repository.UserRepository;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class CurrentSessionService {
    private final UserRepository users;

    public CurrentSessionService(UserRepository users) { this.users = users; }

    @Transactional(readOnly = true)
    public CurrentSessionDto current(String principalEmail) {
        if (principalEmail == null || principalEmail.isBlank()) throw new BadCredentialsException("Invalid session");
        User user = users.findWithOrganizationByEmailIgnoreCase(principalEmail)
                .filter(User::isEnabled).orElseThrow(() -> new BadCredentialsException("Invalid session"));
        var faculty = user.getFaculty();
        var batch = user.getRole() == Role.MAIN_REP ? user.getBatch() : null;
        return new CurrentSessionDto(user.getFirstName() + " " + user.getLastName(), user.getRole(),
                faculty == null ? null : faculty.getId(), faculty == null ? null : faculty.getName(),
                batch == null ? null : batch.getId());
    }
}
