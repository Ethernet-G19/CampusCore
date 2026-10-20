package com.campuscore.backend.service;

import com.campuscore.backend.dto.BatchRequestDto;
import com.campuscore.backend.dto.BatchResponseDto;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.exception.DuplicateResourceException;
import com.campuscore.backend.exception.ResourceNotFoundException;
import com.campuscore.backend.repository.BatchRepository;
import com.campuscore.backend.repository.DegreeRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class BatchServiceTest {

    @Mock
    private BatchRepository batchRepository;

    @Mock
    private DegreeRepository degreeRepository;

    @InjectMocks
    private BatchService batchService;

    @Test
    @DisplayName("Create batch should succeed when degree exists and name is unique in degree")
    void createBatch_Success() {
        UUID degreeId = UUID.randomUUID();
        Faculty faculty = new Faculty("Computing");
        Degree degree = new Degree(degreeId, "SE", faculty);
        BatchRequestDto dto = new BatchRequestDto("Batch 2024", "2024", degreeId);
        Batch savedBatch = new Batch(UUID.randomUUID(), "Batch 2024", "2024", degree);

        when(degreeRepository.findById(degreeId)).thenReturn(Optional.of(degree));
        when(batchRepository.existsByNameIgnoreCaseAndDegreeId("Batch 2024", degreeId)).thenReturn(false);
        when(batchRepository.save(any(Batch.class))).thenReturn(savedBatch);

        BatchResponseDto response = batchService.createBatch(dto);

        assertNotNull(response);
        assertEquals("Batch 2024", response.getName());
        assertEquals("2024", response.getYear());
        assertEquals(degreeId, response.getDegreeId());
        assertEquals("SE", response.getDegreeName());
    }

    @Test
    @DisplayName("Create batch should throw ResourceNotFoundException when degree not found")
    void createBatch_DegreeNotFound() {
        UUID degreeId = UUID.randomUUID();
        BatchRequestDto dto = new BatchRequestDto("Batch 2024", "2024", degreeId);

        when(degreeRepository.findById(degreeId)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> batchService.createBatch(dto));
        verify(batchRepository, never()).save(any(Batch.class));
    }

    @Test
    @DisplayName("Create batch should throw DuplicateResourceException on duplicate name in degree")
    void createBatch_DuplicateName() {
        UUID degreeId = UUID.randomUUID();
        Faculty faculty = new Faculty("Computing");
        Degree degree = new Degree(degreeId, "SE", faculty);
        BatchRequestDto dto = new BatchRequestDto("Batch 2024", "2024", degreeId);

        when(degreeRepository.findById(degreeId)).thenReturn(Optional.of(degree));
        when(batchRepository.existsByNameIgnoreCaseAndDegreeId("Batch 2024", degreeId)).thenReturn(true);

        assertThrows(DuplicateResourceException.class, () -> batchService.createBatch(dto));
        verify(batchRepository, never()).save(any(Batch.class));
    }

    @Test
    @DisplayName("Get all batches with degreeId filter")
    void getAllBatches_WithFilter() {
        UUID degreeId = UUID.randomUUID();
        Faculty faculty = new Faculty("Computing");
        Degree degree = new Degree(degreeId, "SE", faculty);
        Batch b1 = new Batch(UUID.randomUUID(), "Batch 2024", "2024", degree);

        when(degreeRepository.existsById(degreeId)).thenReturn(true);
        when(batchRepository.findByDegreeId(degreeId)).thenReturn(List.of(b1));

        List<BatchResponseDto> results = batchService.getAllBatches(degreeId);

        assertEquals(1, results.size());
        assertEquals("Batch 2024", results.get(0).getName());
    }

    @Test
    @DisplayName("Delete batch should succeed when batch exists")
    void deleteBatch_Success() {
        UUID id = UUID.randomUUID();
        when(batchRepository.existsById(id)).thenReturn(true);

        batchService.deleteBatch(id);

        verify(batchRepository).deleteById(id);
    }
}
