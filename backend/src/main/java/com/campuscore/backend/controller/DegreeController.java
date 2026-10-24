package com.campuscore.backend.controller;

import com.campuscore.backend.dto.BatchResponseDto;
import com.campuscore.backend.dto.DegreeRequestDto;
import com.campuscore.backend.dto.DegreeResponseDto;
import com.campuscore.backend.service.DegreeService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.security.Principal;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/degrees")
public class DegreeController {

    private final DegreeService degreeService;

    public DegreeController(DegreeService degreeService) {
        this.degreeService = degreeService;
    }

    @PostMapping
    public ResponseEntity<DegreeResponseDto> createDegree(@Valid @RequestBody DegreeRequestDto requestDto) {
        DegreeResponseDto created = degreeService.createDegree(requestDto);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @GetMapping
    public ResponseEntity<List<DegreeResponseDto>> getAllDegrees(
            @RequestParam(required = false) UUID facultyId) {
        List<DegreeResponseDto> degrees = degreeService.getAllDegrees(facultyId);
        return ResponseEntity.ok(degrees);
    }

    @GetMapping("/{id}")
    public ResponseEntity<DegreeResponseDto> getDegreeById(@PathVariable UUID id) {
        DegreeResponseDto degree = degreeService.getDegreeById(id);
        return ResponseEntity.ok(degree);
    }

    @PutMapping("/{id}")
    public ResponseEntity<DegreeResponseDto> updateDegree(
            @PathVariable UUID id,
            @Valid @RequestBody DegreeRequestDto requestDto) {
        DegreeResponseDto updated = degreeService.updateDegree(id, requestDto);
        return ResponseEntity.ok(updated);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteDegree(@PathVariable UUID id) {
        degreeService.deleteDegree(id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{id}/batches")
    public ResponseEntity<List<BatchResponseDto>> getBatchesByDegreeId(
            @PathVariable UUID id, Principal actor) {
        List<BatchResponseDto> batches = degreeService.getBatchesByDegreeId(id, actor.getName());
        return ResponseEntity.ok(batches);
    }
}
