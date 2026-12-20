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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.security.access.AccessDeniedException;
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

    private static final String ACTOR_EMAIL = "manager@campus.edu";

    @Mock private BatchRepository batchRepository;
    @Mock private DegreeRepository degreeRepository;
    @Mock private UserRepository userRepository;
    @InjectMocks private BatchService batchService;

    private Faculty faculty;
    private Faculty otherFaculty;
    private Degree degree;
    private Degree otherDegree;

    @BeforeEach
    void setUp() {
        faculty = new Faculty(UUID.randomUUID(), "Computing");
        otherFaculty = new Faculty(UUID.randomUUID(), "Science");
        degree = new Degree(UUID.randomUUID(), "Software Engineering", faculty);
        otherDegree = new Degree(UUID.randomUUID(), "Physics", otherFaculty);
    }

    @Test
    void systemAdminCanCreateBatch() {
        authorize(Role.SYSTEM_ADMIN, null, null);
        when(degreeRepository.findById(degree.getId())).thenReturn(Optional.of(degree));
        when(batchRepository.existsByNameIgnoreCaseAndDegreeId("2025 Intake", degree.getId())).thenReturn(false);
        Batch saved = new Batch(UUID.randomUUID(), "2025 Intake", "2025", degree);
        when(batchRepository.save(any(Batch.class))).thenReturn(saved);

        BatchResponseDto response = batchService.createBatch(
                new BatchRequestDto("2025 Intake", "2025", degree.getId()), ACTOR_EMAIL);

        assertEquals("2025 Intake", response.getName());
        assertEquals(degree.getId(), response.getDegreeId());
    }

    @Test
    void facultyAdminCanCreateBatchOnlyInOwnFaculty() {
        authorize(Role.FACULTY_ADMIN, faculty, null);
        when(degreeRepository.findById(degree.getId())).thenReturn(Optional.of(degree));
        when(batchRepository.existsByNameIgnoreCaseAndDegreeId("2025 Intake", degree.getId())).thenReturn(false);
        when(batchRepository.save(any(Batch.class))).thenAnswer(call -> call.getArgument(0));

        BatchResponseDto response = batchService.createBatch(
                new BatchRequestDto("2025 Intake", "2025", degree.getId()), ACTOR_EMAIL);

        assertEquals(degree.getId(), response.getDegreeId());

        when(degreeRepository.findById(otherDegree.getId())).thenReturn(Optional.of(otherDegree));
        assertThrows(AccessDeniedException.class, () -> batchService.createBatch(
                new BatchRequestDto("Other Batch", "2025", otherDegree.getId()), ACTOR_EMAIL));
        verify(batchRepository, never()).save(argThat(batch -> batch.getDegree().equals(otherDegree)));
    }

    @Test
    void missingDegreeIsReported() {
        authorize(Role.SYSTEM_ADMIN, null, null);
        UUID missingId = UUID.randomUUID();
        when(degreeRepository.findById(missingId)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> batchService.createBatch(
                new BatchRequestDto("2025 Intake", "2025", missingId), ACTOR_EMAIL));
        verify(batchRepository, never()).save(any(Batch.class));
    }

    @Test
    void duplicateBatchNameIsRejected() {
        authorize(Role.SYSTEM_ADMIN, null, null);
        when(degreeRepository.findById(degree.getId())).thenReturn(Optional.of(degree));
        when(batchRepository.existsByNameIgnoreCaseAndDegreeId("2025 Intake", degree.getId())).thenReturn(true);

        assertThrows(DuplicateResourceException.class, () -> batchService.createBatch(
                new BatchRequestDto("2025 Intake", "2025", degree.getId()), ACTOR_EMAIL));
        verify(batchRepository, never()).save(any(Batch.class));
    }

    @Test
    void facultyAdminCannotUpdateBatchIntoAnotherFaculty() {
        authorize(Role.FACULTY_ADMIN, faculty, null);
        Batch existing = new Batch(UUID.randomUUID(), "2024 Intake", "2024", degree);
        when(batchRepository.findById(existing.getId())).thenReturn(Optional.of(existing));
        when(degreeRepository.findById(otherDegree.getId())).thenReturn(Optional.of(otherDegree));

        assertThrows(AccessDeniedException.class, () -> batchService.updateBatch(existing.getId(),
                new BatchRequestDto("Moved Batch", "2025", otherDegree.getId()), ACTOR_EMAIL));
        verify(batchRepository, never()).save(any(Batch.class));
    }

    @Test
    void facultyAdminListsOnlyOwnFacultyBatches() {
        authorize(Role.FACULTY_ADMIN, faculty, null);
        Batch ownBatch = new Batch(UUID.randomUUID(), "2025 Intake", "2025", degree);
        when(batchRepository.findByDegree_Faculty_Id(faculty.getId())).thenReturn(List.of(ownBatch));

        List<BatchResponseDto> result = batchService.getAllBatches(null, ACTOR_EMAIL);

        assertEquals(1, result.size());
        assertEquals(degree.getId(), result.getFirst().getDegreeId());
        verify(batchRepository).findByDegree_Faculty_Id(faculty.getId());
        verify(batchRepository, never()).findAll();
    }

    private Batch ownFacultyBatchWithNumber(String number) {
        authorize(Role.FACULTY_ADMIN, faculty, null);
        Batch existing = new Batch(UUID.randomUUID(), "2024 Intake", "2024", degree);
        existing.setBatchNumber(number);
        when(batchRepository.findById(existing.getId())).thenReturn(Optional.of(existing));
        when(degreeRepository.findById(degree.getId())).thenReturn(Optional.of(degree));
        when(batchRepository.existsByNameIgnoreCaseAndDegreeIdAndIdNot(
                "2024 Intake", degree.getId(), existing.getId())).thenReturn(false);
        when(batchRepository.save(any(Batch.class))).thenAnswer(call -> call.getArgument(0));
        return existing;
    }

    @Test
    void facultyAdminLegacyUpdateInOwnFacultyPreservesBatchNumber() {
        Batch existing = ownFacultyBatchWithNumber("B25");
        BatchRequestDto legacy = new BatchRequestDto("2024 Intake", "2024", degree.getId());

        BatchResponseDto response = batchService.updateBatch(existing.getId(), legacy, ACTOR_EMAIL);

        assertEquals("B25", response.getBatchNumber());
        assertEquals("B25", existing.getBatchNumber());
    }

    @Test
    void facultyAdminExplicitNullInOwnFacultyClearsBatchNumber() {
        Batch existing = ownFacultyBatchWithNumber("B25");
        BatchRequestDto clear = new BatchRequestDto("2024 Intake", "2024", degree.getId());
        clear.setBatchNumber(null);

        BatchResponseDto response = batchService.updateBatch(existing.getId(), clear, ACTOR_EMAIL);

        assertEquals(null, response.getBatchNumber());
        assertEquals(null, existing.getBatchNumber());
    }

    @Test
    void deniedCrossFacultyUpdateLeavesStoredBatchNumberUntouched() {
        authorize(Role.FACULTY_ADMIN, faculty, null);
        Batch existing = new Batch(UUID.randomUUID(), "2024 Intake", "2024", degree);
        existing.setBatchNumber("B25");
        when(batchRepository.findById(existing.getId())).thenReturn(Optional.of(existing));
        when(degreeRepository.findById(otherDegree.getId())).thenReturn(Optional.of(otherDegree));
        BatchRequestDto clearAndMove = new BatchRequestDto("Moved Batch", "2025", otherDegree.getId());
        clearAndMove.setBatchNumber(null);

        assertThrows(AccessDeniedException.class,
                () -> batchService.updateBatch(existing.getId(), clearAndMove, ACTOR_EMAIL));

        assertEquals("B25", existing.getBatchNumber());
        verify(batchRepository, never()).save(any(Batch.class));
    }
    private void authorize(Role role, Faculty assignedFaculty, Batch assignedBatch) {
        User actor = new User();
        actor.setEmail(ACTOR_EMAIL);
        actor.setRole(role);
        actor.setFaculty(assignedFaculty);
        actor.setBatch(assignedBatch);
        when(userRepository.findWithOrganizationByEmailIgnoreCase(ACTOR_EMAIL))
                .thenReturn(Optional.of(actor));
    }
}
