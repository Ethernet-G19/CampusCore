package com.campuscore.backend.service;

import com.campuscore.backend.dto.BatchRequestDto;
import com.campuscore.backend.dto.BatchResponseDto;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.exception.DuplicateResourceException;
import com.campuscore.backend.exception.ResourceNotFoundException;
import com.campuscore.backend.repository.BatchRepository;
import com.campuscore.backend.repository.DegreeRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
@Transactional
public class BatchService {

    private final BatchRepository batchRepository;
    private final DegreeRepository degreeRepository;

    public BatchService(BatchRepository batchRepository, DegreeRepository degreeRepository) {
        this.batchRepository = batchRepository;
        this.degreeRepository = degreeRepository;
    }

    public BatchResponseDto createBatch(BatchRequestDto requestDto) {
        Degree degree = degreeRepository.findById(requestDto.getDegreeId())
                .orElseThrow(() -> new ResourceNotFoundException("Degree not found with ID: " + requestDto.getDegreeId()));

        String trimmedName = requestDto.getName().trim();
        if (batchRepository.existsByNameIgnoreCaseAndDegreeId(trimmedName, degree.getId())) {
            throw new DuplicateResourceException(
                    "Batch with name '" + trimmedName + "' already exists in degree '" + degree.getName() + "'"
            );
        }

        Batch batch = new Batch(trimmedName, requestDto.getYear().trim(), degree);
        Batch savedBatch = batchRepository.save(batch);
        return BatchResponseDto.fromEntity(savedBatch);
    }

    @Transactional(readOnly = true)
    public List<BatchResponseDto> getAllBatches(UUID degreeId) {
        List<Batch> batches;
        if (degreeId != null) {
            if (!degreeRepository.existsById(degreeId)) {
                throw new ResourceNotFoundException("Degree not found with ID: " + degreeId);
            }
            batches = batchRepository.findByDegreeId(degreeId);
        } else {
            batches = batchRepository.findAll();
        }

        return batches.stream()
                .map(BatchResponseDto::fromEntity)
                .toList();
    }

    @Transactional(readOnly = true)
    public BatchResponseDto getBatchById(UUID id) {
        Batch batch = batchRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Batch not found with ID: " + id));
        return BatchResponseDto.fromEntity(batch);
    }

    public BatchResponseDto updateBatch(UUID id, BatchRequestDto requestDto) {
        Batch batch = batchRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Batch not found with ID: " + id));

        Degree degree = degreeRepository.findById(requestDto.getDegreeId())
                .orElseThrow(() -> new ResourceNotFoundException("Degree not found with ID: " + requestDto.getDegreeId()));

        String trimmedName = requestDto.getName().trim();
        if (batchRepository.existsByNameIgnoreCaseAndDegreeIdAndIdNot(trimmedName, degree.getId(), id)) {
            throw new DuplicateResourceException(
                    "Batch with name '" + trimmedName + "' already exists in degree '" + degree.getName() + "'"
            );
        }

        batch.setName(trimmedName);
        batch.setYear(requestDto.getYear().trim());
        batch.setDegree(degree);
        Batch updatedBatch = batchRepository.save(batch);
        return BatchResponseDto.fromEntity(updatedBatch);
    }

    public void deleteBatch(UUID id) {
        if (!batchRepository.existsById(id)) {
            throw new ResourceNotFoundException("Batch not found with ID: " + id);
        }
        batchRepository.deleteById(id);
    }
}
