package com.campuscore.backend.controller;

import com.campuscore.backend.dto.BatchRequestDto;
import com.campuscore.backend.dto.BatchResponseDto;
import com.campuscore.backend.service.BatchService;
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
@RequestMapping("/api/v1/batches")
public class BatchController {

    private final BatchService batchService;

    public BatchController(BatchService batchService) {
        this.batchService = batchService;
    }

    @PostMapping
    public ResponseEntity<BatchResponseDto> createBatch(
            @Valid @RequestBody BatchRequestDto requestDto,
            Principal actor) {
        BatchResponseDto created = batchService.createBatch(requestDto, actor.getName());
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @GetMapping
    public ResponseEntity<List<BatchResponseDto>> getAllBatches(
            @RequestParam(required = false) UUID degreeId,
            Principal actor) {
        List<BatchResponseDto> batches = batchService.getAllBatches(degreeId, actor.getName());
        return ResponseEntity.ok(batches);
    }

    @GetMapping("/{id}")
    public ResponseEntity<BatchResponseDto> getBatchById(
            @PathVariable UUID id, Principal actor) {
        BatchResponseDto batch = batchService.getBatchById(id, actor.getName());
        return ResponseEntity.ok(batch);
    }

    @PutMapping("/{id}")
    public ResponseEntity<BatchResponseDto> updateBatch(
            @PathVariable UUID id,
            @Valid @RequestBody BatchRequestDto requestDto,
            Principal actor) {
        BatchResponseDto updated = batchService.updateBatch(id, requestDto, actor.getName());
        return ResponseEntity.ok(updated);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteBatch(@PathVariable UUID id, Principal actor) {
        batchService.deleteBatch(id, actor.getName());
        return ResponseEntity.noContent().build();
    }
}
