package com.campuscore.backend.service;

import com.campuscore.backend.dto.BatchResponseDto;
import com.campuscore.backend.dto.DegreeRequestDto;
import com.campuscore.backend.dto.DegreeResponseDto;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.exception.DuplicateResourceException;
import com.campuscore.backend.exception.InvalidOperationException;
import com.campuscore.backend.exception.ResourceNotFoundException;
import com.campuscore.backend.repository.BatchRepository;
import com.campuscore.backend.repository.DegreeRepository;
import com.campuscore.backend.repository.FacultyRepository;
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
class DegreeServiceTest {

    @Mock
    private DegreeRepository degreeRepository;

    @Mock
    private FacultyRepository facultyRepository;

    @Mock
    private BatchRepository batchRepository;

    @InjectMocks
    private DegreeService degreeService;

    @Test
    @DisplayName("Create degree should succeed when faculty exists and name is unique in faculty")
    void createDegree_Success() {
        UUID facultyId = UUID.randomUUID();
        Faculty faculty = new Faculty(facultyId, "Computing");
        DegreeRequestDto dto = new DegreeRequestDto("Software Engineering", facultyId);
        Degree savedDegree = new Degree(UUID.randomUUID(), "Software Engineering", faculty);

        when(facultyRepository.findById(facultyId)).thenReturn(Optional.of(faculty));
        when(degreeRepository.existsByNameIgnoreCaseAndFacultyId("Software Engineering", facultyId)).thenReturn(false);
        when(degreeRepository.save(any(Degree.class))).thenReturn(savedDegree);

        DegreeResponseDto response = degreeService.createDegree(dto);

        assertNotNull(response);
        assertEquals("Software Engineering", response.getName());
        assertEquals(facultyId, response.getFacultyId());
        assertEquals("Computing", response.getFacultyName());
    }

    @Test
    @DisplayName("Create degree should throw ResourceNotFoundException when faculty does not exist")
    void createDegree_FacultyNotFound() {
        UUID facultyId = UUID.randomUUID();
        DegreeRequestDto dto = new DegreeRequestDto("SE", facultyId);

        when(facultyRepository.findById(facultyId)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> degreeService.createDegree(dto));
        verify(degreeRepository, never()).save(any(Degree.class));
    }

    @Test
    @DisplayName("Create degree should throw DuplicateResourceException when name exists in faculty")
    void createDegree_DuplicateNameInFaculty() {
        UUID facultyId = UUID.randomUUID();
        Faculty faculty = new Faculty(facultyId, "Computing");
        DegreeRequestDto dto = new DegreeRequestDto("SE", facultyId);

        when(facultyRepository.findById(facultyId)).thenReturn(Optional.of(faculty));
        when(degreeRepository.existsByNameIgnoreCaseAndFacultyId("SE", facultyId)).thenReturn(true);

        assertThrows(DuplicateResourceException.class, () -> degreeService.createDegree(dto));
        verify(degreeRepository, never()).save(any(Degree.class));
    }

    @Test
    @DisplayName("Get all degrees with facultyId filter")
    void getAllDegrees_WithFilter() {
        UUID facultyId = UUID.randomUUID();
        Faculty faculty = new Faculty(facultyId, "Computing");
        Degree d1 = new Degree(UUID.randomUUID(), "SE", faculty);

        when(facultyRepository.existsById(facultyId)).thenReturn(true);
        when(degreeRepository.findByFacultyId(facultyId)).thenReturn(List.of(d1));

        List<DegreeResponseDto> results = degreeService.getAllDegrees(facultyId);

        assertEquals(1, results.size());
        assertEquals("SE", results.get(0).getName());
    }

    @Test
    @DisplayName("Delete degree should throw InvalidOperationException when batches exist")
    void deleteDegree_HasBatches() {
        UUID degreeId = UUID.randomUUID();
        when(degreeRepository.existsById(degreeId)).thenReturn(true);
        when(batchRepository.existsByDegreeId(degreeId)).thenReturn(true);

        assertThrows(InvalidOperationException.class, () -> degreeService.deleteDegree(degreeId));
        verify(degreeRepository, never()).deleteById(any(UUID.class));
    }

    @Test
    @DisplayName("Get batches by degree ID should return list")
    void getBatchesByDegreeId_Success() {
        UUID degreeId = UUID.randomUUID();
        Faculty faculty = new Faculty(UUID.randomUUID(), "Computing");
        Degree degree = new Degree(degreeId, "SE", faculty);
        Batch b1 = new Batch(UUID.randomUUID(), "Batch 2024", "2024", degree);

        when(degreeRepository.existsById(degreeId)).thenReturn(true);
        when(batchRepository.findByDegreeId(degreeId)).thenReturn(List.of(b1));

        List<BatchResponseDto> results = degreeService.getBatchesByDegreeId(degreeId);

        assertEquals(1, results.size());
        assertEquals("Batch 2024", results.get(0).getName());
    }
}
