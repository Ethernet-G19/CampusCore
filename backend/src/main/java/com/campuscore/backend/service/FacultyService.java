package com.campuscore.backend.service;

import com.campuscore.backend.dto.DegreeResponseDto;
import com.campuscore.backend.dto.FacultyRequestDto;
import com.campuscore.backend.dto.FacultyResponseDto;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.exception.DuplicateResourceException;
import com.campuscore.backend.exception.InvalidOperationException;
import com.campuscore.backend.exception.ResourceNotFoundException;
import com.campuscore.backend.repository.DegreeRepository;
import com.campuscore.backend.repository.FacultyRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
@Transactional
public class FacultyService {

    private final FacultyRepository facultyRepository;
    private final DegreeRepository degreeRepository;

    public FacultyService(FacultyRepository facultyRepository, DegreeRepository degreeRepository) {
        this.facultyRepository = facultyRepository;
        this.degreeRepository = degreeRepository;
    }

    public FacultyResponseDto createFaculty(FacultyRequestDto requestDto) {
        String trimmedName = requestDto.getName().trim();
        if (facultyRepository.existsByNameIgnoreCase(trimmedName)) {
            throw new DuplicateResourceException("Faculty with name '" + trimmedName + "' already exists");
        }

        Faculty faculty = new Faculty(trimmedName);
        Faculty savedFaculty = facultyRepository.save(faculty);
        return FacultyResponseDto.fromEntity(savedFaculty);
    }

    @Transactional(readOnly = true)
    public List<FacultyResponseDto> getAllFaculties() {
        return facultyRepository.findAll().stream()
                .map(FacultyResponseDto::fromEntity)
                .toList();
    }

    @Transactional(readOnly = true)
    public FacultyResponseDto getFacultyById(UUID id) {
        Faculty faculty = facultyRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Faculty not found with ID: " + id));
        return FacultyResponseDto.fromEntity(faculty);
    }

    public FacultyResponseDto updateFaculty(UUID id, FacultyRequestDto requestDto) {
        Faculty faculty = facultyRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Faculty not found with ID: " + id));

        String trimmedName = requestDto.getName().trim();
        if (facultyRepository.existsByNameIgnoreCaseAndIdNot(trimmedName, id)) {
            throw new DuplicateResourceException("Faculty with name '" + trimmedName + "' already exists");
        }

        faculty.setName(trimmedName);
        Faculty updatedFaculty = facultyRepository.save(faculty);
        return FacultyResponseDto.fromEntity(updatedFaculty);
    }

    public void deleteFaculty(UUID id) {
        if (!facultyRepository.existsById(id)) {
            throw new ResourceNotFoundException("Faculty not found with ID: " + id);
        }

        if (degreeRepository.existsByFacultyId(id)) {
            throw new InvalidOperationException("Cannot delete faculty with ID: " + id + " because it still has associated degrees");
        }

        facultyRepository.deleteById(id);
    }

    @Transactional(readOnly = true)
    public List<DegreeResponseDto> getDegreesByFacultyId(UUID facultyId) {
        if (!facultyRepository.existsById(facultyId)) {
            throw new ResourceNotFoundException("Faculty not found with ID: " + facultyId);
        }
        return degreeRepository.findByFacultyId(facultyId).stream()
                .map(DegreeResponseDto::fromEntity)
                .toList();
    }
}
