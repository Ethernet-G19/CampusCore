package com.campuscore.backend.controller;

import com.campuscore.backend.dto.CurrentSessionDto;
import com.campuscore.backend.service.CurrentSessionService;
import java.security.Principal;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/session")
public class CurrentSessionController {
    private final CurrentSessionService sessions;

    public CurrentSessionController(CurrentSessionService sessions) { this.sessions = sessions; }

    @GetMapping
    public ResponseEntity<CurrentSessionDto> current(Principal principal) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(sessions.current(principal == null ? null : principal.getName()));
    }
}
