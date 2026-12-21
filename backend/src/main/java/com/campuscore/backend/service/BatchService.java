package com.campuscore.backend.service;

import com.campuscore.backend.dto.BatchRequestDto;
import com.campuscore.backend.dto.BatchResponseDto;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.exception.DuplicateResourceException;
import com.campuscore.backend.exception.ResourceNotFoundException;
import com.campuscore.backend.repository.BatchRepository;
import com.campuscore.backend.repository.DegreeRepository;
import com.campuscore.backend.repository.UserRepository;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
@Transactional
public class BatchService {

    private final BatchRepository batchRepository;
    private final DegreeRepository degreeRepository;
    private final UserRepository userRepository;

    public BatchService(BatchRepository batchRepository, DegreeRepository degreeRepository,
                        UserRepository userRepository) {
        this.batchRepository = batchRepository;
        this.degreeRepository = degreeRepository;
        this.userRepository = userRepository;
    }

    public BatchResponseDto createBatch(BatchRequestDto requestDto, String actorEmail) {
        User actor = loadActor(actorEmail);
        Degree degree = findDegree(requestDto.getDegreeId());
        requireBatchWriteAccess(actor, degree.getFaculty().getId());

        String trimmedName = requestDto.getName().trim();
        if (batchRepository.existsByNameIgnoreCaseAndDegreeId(trimmedName, degree.getId())) {
            throw new DuplicateResourceException(
                    "Batch with name '" + trimmedName + "' already exists in degree '" + degree.getName() + "'");
        }

        Batch batch = new Batch(trimmedName, requestDto.getYear().trim(), degree);
        batch.setBatchNumber(normalizeBatchNumber(requestDto.getBatchNumber()));
        Batch savedBatch = batchRepository.save(batch);
        return BatchResponseDto.fromEntity(savedBatch);
    }

    @Transactional(readOnly = true)
    public List<BatchResponseDto> getAllBatches(UUID degreeId, String actorEmail) {
        User actor = loadActor(actorEmail);
        List<Batch> batches;

        if (actor.getRole() == Role.SYSTEM_ADMIN) {
            if (degreeId != null) {
                if (!degreeRepository.existsById(degreeId)) {
                    throw new ResourceNotFoundException("Degree not found with ID: " + degreeId);
                }
                batches = batchRepository.findByDegreeId(degreeId);
            } else {
                batches = batchRepository.findAll();
            }
        } else if (actor.getRole() == Role.FACULTY_ADMIN) {
            UUID facultyId = requireActorFaculty(actor);
            if (degreeId != null) {
                Degree degree = findDegree(degreeId);
                requireFacultyAccess(actor, degree.getFaculty().getId());
                batches = batchRepository.findByDegreeId(degreeId);
            } else {
                batches = batchRepository.findByDegree_Faculty_Id(facultyId);
            }
        } else if (actor.getBatch() != null) {
            Batch assignedBatch = actor.getBatch();
            if (degreeId != null && !degreeId.equals(assignedBatch.getDegree().getId())) {
                throw new AccessDeniedException("You cannot view batches outside your assigned batch.");
            }
            batches = List.of(assignedBatch);
        } else {
            throw new AccessDeniedException("Your account is not assigned to a batch.");
        }

        return batches.stream().map(BatchResponseDto::fromEntity).toList();
    }

    @Transactional(readOnly = true)
    public BatchResponseDto getBatchById(UUID id, String actorEmail) {
        User actor = loadActor(actorEmail);
        Batch batch = findBatch(id);
        requireBatchAccess(actor, batch);
        return BatchResponseDto.fromEntity(batch);
    }

    public BatchResponseDto updateBatch(UUID id, BatchRequestDto requestDto, String actorEmail) {
        User actor = loadActor(actorEmail);
        Batch batch = findBatch(id);
        requireBatchAccess(actor, batch);

        Degree degree = findDegree(requestDto.getDegreeId());
        requireBatchWriteAccess(actor, degree.getFaculty().getId());

        String trimmedName = requestDto.getName().trim();
        if (batchRepository.existsByNameIgnoreCaseAndDegreeIdAndIdNot(trimmedName, degree.getId(), id)) {
            throw new DuplicateResourceException(
                    "Batch with name '" + trimmedName + "' already exists in degree '" + degree.getName() + "'");
        }

        batch.setName(trimmedName);
        batch.setYear(requestDto.getYear().trim());
        if (requestDto.isBatchNumberProvided()) {
            batch.setBatchNumber(normalizeBatchNumber(requestDto.getBatchNumber()));
        }
        batch.setDegree(degree);
        return BatchResponseDto.fromEntity(batchRepository.save(batch));
    }

    public void deleteBatch(UUID id, String actorEmail) {
        User actor = loadActor(actorEmail);
        Batch batch = findBatch(id);
        requireBatchAccess(actor, batch);
        batchRepository.delete(batch);
    }

    private User loadActor(String email) {
        return userRepository.findWithOrganizationByEmailIgnoreCase(email)
                .orElseThrow(() -> new AccessDeniedException("Authenticated account was not found."));
    }

    private Degree findDegree(UUID id) {
        return degreeRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Degree not found with ID: " + id));
    }

    private Batch findBatch(UUID id) {
        return batchRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Batch not found with ID: " + id));
    }

    private String normalizeBatchNumber(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return value.trim().toUpperCase(Locale.ROOT);
    }

    private void requireBatchWriteAccess(User actor, UUID targetFacultyId) {
        if (actor.getRole() == Role.SYSTEM_ADMIN) {
            return;
        }
        if (actor.getRole() != Role.FACULTY_ADMIN) {
            throw new AccessDeniedException("Only System Admins and Faculty Admins can manage batches.");
        }
        requireFacultyAccess(actor, targetFacultyId);
    }

    private void requireBatchAccess(User actor, Batch batch) {
        if (actor.getRole() == Role.SYSTEM_ADMIN) {
            return;
        }
        UUID batchFacultyId = batch.getDegree().getFaculty().getId();
        if (actor.getRole() == Role.FACULTY_ADMIN) {
            requireFacultyAccess(actor, batchFacultyId);
            return;
        }
        if (actor.getBatch() == null || !actor.getBatch().getId().equals(batch.getId())) {
            throw new AccessDeniedException("You cannot access a batch outside your assigned organization.");
        }
    }

    private void requireFacultyAccess(User actor, UUID targetFacultyId) {
        if (!targetFacultyId.equals(requireActorFaculty(actor))) {
            throw new AccessDeniedException("You cannot manage resources outside your faculty.");
        }
    }

    private UUID requireActorFaculty(User actor) {
        Faculty faculty = actor.getFaculty();
        if (faculty == null) {
            throw new AccessDeniedException("Your account is not assigned to a faculty.");
        }
        return faculty.getId();
    }
}