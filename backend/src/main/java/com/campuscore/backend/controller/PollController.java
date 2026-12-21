package com.campuscore.backend.controller;

import com.campuscore.backend.dto.PollResultsDto;
import com.campuscore.backend.dto.VoteRequestDto;
import com.campuscore.backend.service.PollService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.security.Principal;
import java.util.UUID;

/** Thin reception desk: who is asking comes from the login, every rule lives in PollService. */
@RestController
@RequestMapping("/api/v1/polls")
public class PollController {

    private final PollService pollService;

    public PollController(PollService pollService) {
        this.pollService = pollService;
    }

    @PostMapping("/{pollId}/votes")
    public ResponseEntity<PollResultsDto> vote(@PathVariable UUID pollId,
                                               @Valid @RequestBody VoteRequestDto request,
                                               Principal actor) {
        return ResponseEntity.ok(pollService.vote(pollId, request.getOptionId(), actor.getName()));
    }

    @PatchMapping("/{pollId}/close")
    public ResponseEntity<PollResultsDto> close(@PathVariable UUID pollId, Principal actor) {
        return ResponseEntity.ok(pollService.close(pollId, actor.getName()));
    }

    @GetMapping("/{pollId}/results")
    public ResponseEntity<PollResultsDto> results(@PathVariable UUID pollId, Principal actor) {
        return ResponseEntity.ok(pollService.results(pollId, actor.getName()));
    }
}