package com.campuscore.backend.service;

import com.campuscore.backend.dto.BatchResponseDto;
import com.campuscore.backend.dto.DegreeRequestDto;
import com.campuscore.backend.dto.DegreeResponseDto;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.exception.DuplicateResourceException;
import com.campuscore.backend.exception.InvalidOperationException;
import com.campuscore.backend.exception.ResourceNotFoundException;
import com.campuscore.backend.repository.BatchRepository;
import com.campuscore.backend.repository.DegreeRepository;
import com.campuscore.backend.repository.FacultyRepository;
import com.campuscore.backend.repository.UserRepository;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
@Transactional
public class DegreeService {

    private final DegreeRepository degreeRepository;
    private final FacultyRepository facultyRepository;
    private final BatchRepository batchRepository;
    private final UserRepository userRepository;

    public DegreeService(DegreeRepository degreeRepository, FacultyRepository facultyRepository,
                         BatchRepository batchRepository, UserRepository userRepository) {
        this.degreeRepository = degreeRepository;
        this.facultyRepository = facultyRepository;
        this.batchRepository = batchRepository;
        this.userRepository = userRepository;
    }

    public DegreeResponseDto createDegree(DegreeRequestDto requestDto) {
        Faculty faculty = facultyRepository.findById(requestDto.getFacultyId())
                .orElseThrow(() -> new ResourceNotFoundException("Faculty not found with ID: " + requestDto.getFacultyId()));

        String trimmedName = requestDto.getName().trim();
        if (degreeRepository.existsByNameIgnoreCaseAndFacultyId(trimmedName, faculty.getId())) {
            throw new DuplicateResourceException(
                    "Degree with name '" + trimmedName + "' already exists in faculty '" + faculty.getName() + "'"
            );
        }

        Degree degree = new Degree(trimmedName, faculty);
        Degree savedDegree = degreeRepository.save(degree);
        return DegreeResponseDto.fromEntity(savedDegree);
    }

    @Transactional(readOnly = true)
    public List<DegreeResponseDto> getAllDegrees(UUID facultyId) {
        List<Degree> degrees;
        if (facultyId != null) {
            if (!facultyRepository.existsById(facultyId)) {
                throw new ResourceNotFoundException("Faculty not found with ID: " + facultyId);
            }
            degrees = degreeRepository.findByFacultyId(facultyId);
        } else {
            degrees = degreeRepository.findAll();
        }

        return degrees.stream()
                .map(DegreeResponseDto::fromEntity)
                .toList();
    }

    @Transactional(readOnly = true)
    public DegreeResponseDto getDegreeById(UUID id) {
        Degree degree = degreeRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Degree not found with ID: " + id));
        return DegreeResponseDto.fromEntity(degree);
    }

    public DegreeResponseDto updateDegree(UUID id, DegreeRequestDto requestDto) {
        Degree degree = degreeRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Degree not found with ID: " + id));

        Faculty faculty = facultyRepository.findById(requestDto.getFacultyId())
                .orElseThrow(() -> new ResourceNotFoundException("Faculty not found with ID: " + requestDto.getFacultyId()));

        String trimmedName = requestDto.getName().trim();
        if (degreeRepository.existsByNameIgnoreCaseAndFacultyIdAndIdNot(trimmedName, faculty.getId(), id)) {
            throw new DuplicateResourceException(
                    "Degree with name '" + trimmedName + "' already exists in faculty '" + faculty.getName() + "'"
            );
        }

        degree.setName(trimmedName);
        degree.setFaculty(faculty);
        Degree updatedDegree = degreeRepository.save(degree);
        return DegreeResponseDto.fromEntity(updatedDegree);
    }

    public void deleteDegree(UUID id) {
        if (!degreeRepository.existsById(id)) {
            throw new ResourceNotFoundException("Degree not found with ID: " + id);
        }

        if (batchRepository.existsByDegreeId(id)) {
            throw new InvalidOperationException("Cannot delete degree with ID: " + id + " because it still has associated batches");
        }

        degreeRepository.deleteById(id);
    }

    @Transactional(readOnly = true)
    public List<BatchResponseDto> getBatchesByDegreeId(UUID degreeId, String actorEmail) {
        User actor = userRepository.findWithOrganizationByEmailIgnoreCase(actorEmail)
                .orElseThrow(() -> new AccessDeniedException("Authenticated account was not found."));
        Degree degree = degreeRepository.findById(degreeId)
                .orElseThrow(() -> new ResourceNotFoundException("Degree not found with ID: " + degreeId));

        if (actor.getRole() == Role.FACULTY_ADMIN) {
            if (actor.getFaculty() == null
                    || !degree.getFaculty().getId().equals(actor.getFaculty().getId())) {
                throw new AccessDeniedException("You cannot access batches outside your faculty.");
            }
        } else if (actor.getRole() != Role.SYSTEM_ADMIN) {
            if (actor.getBatch() == null
                    || !degreeId.equals(actor.getBatch().getDegree().getId())) {
                throw new AccessDeniedException("You cannot access batches outside your assigned batch.");
            }
        }
        return batchRepository.findByDegreeId(degreeId).stream()
                .map(BatchResponseDto::fromEntity)
                .toList();
    }
}
