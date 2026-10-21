package com.campuscore.backend.service;

import com.campuscore.backend.dto.DegreeResponseDto;
import com.campuscore.backend.dto.FacultyRequestDto;
import com.campuscore.backend.dto.FacultyResponseDto;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.exception.DuplicateResourceException;
import com.campuscore.backend.exception.InvalidOperationException;
import com.campuscore.backend.exception.ResourceNotFoundException;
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
class FacultyServiceTest {

    @Mock
    private FacultyRepository facultyRepository;

    @Mock
    private DegreeRepository degreeRepository;

    @InjectMocks
    private FacultyService facultyService;

    @Test
    @DisplayName("Create faculty should succeed when name is unique")
    void createFaculty_Success() {
        FacultyRequestDto dto = new FacultyRequestDto("Faculty of Computing");
        Faculty savedFaculty = new Faculty(UUID.randomUUID(), "Faculty of Computing");

        when(facultyRepository.existsByNameIgnoreCase("Faculty of Computing")).thenReturn(false);
        when(facultyRepository.save(any(Faculty.class))).thenReturn(savedFaculty);

        FacultyResponseDto response = facultyService.createFaculty(dto);

        assertNotNull(response);
        assertEquals(savedFaculty.getId(), response.getId());
        assertEquals("Faculty of Computing", response.getName());
        verify(facultyRepository).save(any(Faculty.class));
    }

    @Test
    @DisplayName("Create faculty should throw DuplicateResourceException when name exists")
    void createFaculty_DuplicateName_ThrowsException() {
        FacultyRequestDto dto = new FacultyRequestDto("Faculty of Computing");

        when(facultyRepository.existsByNameIgnoreCase("Faculty of Computing")).thenReturn(true);

        assertThrows(DuplicateResourceException.class, () -> facultyService.createFaculty(dto));
        verify(facultyRepository, never()).save(any(Faculty.class));
    }

    @Test
    @DisplayName("Get all faculties should return mapped list")
    void getAllFaculties_Success() {
        Faculty f1 = new Faculty(UUID.randomUUID(), "Faculty of Computing");
        Faculty f2 = new Faculty(UUID.randomUUID(), "Faculty of Engineering");

        when(facultyRepository.findAll()).thenReturn(List.of(f1, f2));

        List<FacultyResponseDto> results = facultyService.getAllFaculties();

        assertEquals(2, results.size());
        assertEquals("Faculty of Computing", results.get(0).getName());
        assertEquals("Faculty of Engineering", results.get(1).getName());
    }

    @Test
    @DisplayName("Get faculty by ID should return faculty when found")
    void getFacultyById_Success() {
        UUID id = UUID.randomUUID();
        Faculty faculty = new Faculty(id, "Faculty of Science");

        when(facultyRepository.findById(id)).thenReturn(Optional.of(faculty));

        FacultyResponseDto response = facultyService.getFacultyById(id);

        assertNotNull(response);
        assertEquals(id, response.getId());
        assertEquals("Faculty of Science", response.getName());
    }

    @Test
    @DisplayName("Get faculty by ID should throw ResourceNotFoundException when not found")
    void getFacultyById_NotFound_ThrowsException() {
        UUID id = UUID.randomUUID();
        when(facultyRepository.findById(id)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> facultyService.getFacultyById(id));
    }

    @Test
    @DisplayName("Update faculty should update and return faculty")
    void updateFaculty_Success() {
        UUID id = UUID.randomUUID();
        Faculty existing = new Faculty(id, "Old Faculty");
        FacultyRequestDto dto = new FacultyRequestDto("New Faculty");
        Faculty updated = new Faculty(id, "New Faculty");

        when(facultyRepository.findById(id)).thenReturn(Optional.of(existing));
        when(facultyRepository.existsByNameIgnoreCaseAndIdNot("New Faculty", id)).thenReturn(false);
        when(facultyRepository.save(existing)).thenReturn(updated);

        FacultyResponseDto response = facultyService.updateFaculty(id, dto);

        assertEquals("New Faculty", response.getName());
        verify(facultyRepository).save(existing);
    }

    @Test
    @DisplayName("Update faculty should throw DuplicateResourceException on duplicate name")
    void updateFaculty_DuplicateName_ThrowsException() {
        UUID id = UUID.randomUUID();
        Faculty existing = new Faculty(id, "Old Faculty");
        FacultyRequestDto dto = new FacultyRequestDto("Existing Faculty");

        when(facultyRepository.findById(id)).thenReturn(Optional.of(existing));
        when(facultyRepository.existsByNameIgnoreCaseAndIdNot("Existing Faculty", id)).thenReturn(true);

        assertThrows(DuplicateResourceException.class, () -> facultyService.updateFaculty(id, dto));
        verify(facultyRepository, never()).save(any(Faculty.class));
    }

    @Test
    @DisplayName("Delete faculty should delete when no degrees exist")
    void deleteFaculty_Success() {
        UUID id = UUID.randomUUID();
        when(facultyRepository.existsById(id)).thenReturn(true);
        when(degreeRepository.existsByFacultyId(id)).thenReturn(false);

        facultyService.deleteFaculty(id);

        verify(facultyRepository).deleteById(id);
    }

    @Test
    @DisplayName("Delete faculty should throw InvalidOperationException when degrees exist")
    void deleteFaculty_HasDegrees_ThrowsInvalidOperationException() {
        UUID id = UUID.randomUUID();
        when(facultyRepository.existsById(id)).thenReturn(true);
        when(degreeRepository.existsByFacultyId(id)).thenReturn(true);

        assertThrows(InvalidOperationException.class, () -> facultyService.deleteFaculty(id));
        verify(facultyRepository, never()).deleteById(id);
    }

    @Test
    @DisplayName("Get degrees by faculty ID should return list")
    void getDegreesByFacultyId_Success() {
        UUID facultyId = UUID.randomUUID();
        Faculty faculty = new Faculty(facultyId, "Computing");
        Degree d1 = new Degree(UUID.randomUUID(), "Software Engineering", faculty);

        when(facultyRepository.existsById(facultyId)).thenReturn(true);
        when(degreeRepository.findByFacultyId(facultyId)).thenReturn(List.of(d1));

        List<DegreeResponseDto> results = facultyService.getDegreesByFacultyId(facultyId);

        assertEquals(1, results.size());
        assertEquals("Software Engineering", results.get(0).getName());
        assertEquals(facultyId, results.get(0).getFacultyId());
    }
}
