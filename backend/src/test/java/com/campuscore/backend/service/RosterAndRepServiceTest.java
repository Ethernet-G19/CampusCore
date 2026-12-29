package com.campuscore.backend.service;

import com.campuscore.backend.dto.ActivationStatus;
import com.campuscore.backend.dto.RosterMemberDto;
import com.campuscore.backend.dto.SubRepStatusResponseDto;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.MagicLinkToken;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.exception.InvalidOperationException;
import com.campuscore.backend.repository.BatchRepository;
import com.campuscore.backend.repository.DegreeRepository;
import com.campuscore.backend.repository.FacultyRepository;
import com.campuscore.backend.repository.MagicLinkTokenRepository;
import com.campuscore.backend.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anySet;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class RosterAndRepServiceTest {

    private static final String ACTOR_EMAIL = "actor@uom.lk";

    @Mock private UserRepository userRepository;
    @Mock private MagicLinkTokenRepository magicLinkTokenRepository;
    @Mock private FacultyRepository facultyRepository;
    @Mock private DegreeRepository degreeRepository;
    @Mock private BatchRepository batchRepository;

    @InjectMocks private RosterAndRepService rosterAndRepService;

    private Faculty facultyA;
    private Faculty facultyB;
    private Degree degreeA;
    private Degree degreeB;
    private Batch batchA1;
    private Batch batchA2;
    private Batch batchB1;

    @BeforeEach
    void setUp() {
        facultyA = new Faculty(UUID.randomUUID(), "Engineering");
        facultyB = new Faculty(UUID.randomUUID(), "Science");
        degreeA = new Degree(UUID.randomUUID(), "CSE", facultyA);
        degreeB = new Degree(UUID.randomUUID(), "Physics", facultyB);
        batchA1 = new Batch(UUID.randomUUID(), "Batch 24", "2024", degreeA);
        batchA2 = new Batch(UUID.randomUUID(), "Batch 25", "2025", degreeA);
        batchB1 = new Batch(UUID.randomUUID(), "Sci 24", "2024", degreeB);
    }

    @Test
    void mainRepRosterIncludesActiveAndPendingStudentsInAssignedBatchOnly() {
        User mainRep = user(UUID.randomUUID(), ACTOR_EMAIL, Role.MAIN_REP, facultyA, batchA1, true);
        User activeStudent = user(UUID.randomUUID(), "active@uom.lk", Role.STUDENT, facultyA, batchA1, true);
        MagicLinkToken pendingToken = pendingToken("pending@uom.lk", Role.STUDENT, facultyA, batchA1);
        MagicLinkToken duplicateForActive = pendingToken("active@uom.lk", Role.SUB_REP, facultyA, batchA1);

        when(userRepository.findWithOrganizationByEmailIgnoreCase(ACTOR_EMAIL)).thenReturn(Optional.of(mainRep));
        when(userRepository.findWithOrganizationByBatch_IdAndRoleInOrderByCreatedAtDesc(eq(batchA1.getId()), anySet()))
                .thenReturn(List.of(activeStudent));
        when(magicLinkTokenRepository.findByBatch_IdAndIsUsedFalseAndExpiresAtAfterOrderByCreatedAtDesc(
                eq(batchA1.getId()), any(Instant.class)))
                .thenReturn(List.of(duplicateForActive, pendingToken));

        List<RosterMemberDto> roster = rosterAndRepService.getRoster(null, null, null, null, null, ACTOR_EMAIL);

        assertEquals(2, roster.size());
        assertEquals("active@uom.lk", roster.get(0).email());
        assertEquals(ActivationStatus.ACTIVE, roster.get(0).activationStatus());
        assertEquals("pending@uom.lk", roster.get(1).email());
        assertEquals(ActivationStatus.PENDING, roster.get(1).activationStatus());
        assertNotNull(roster.get(1).invitationExpiresAt());
    }

    @Test
    void rosterPagingSearchAndNoMatchUseScopedTotals() {
        User mainRep = user(UUID.randomUUID(), ACTOR_EMAIL, Role.MAIN_REP, facultyA, batchA1, true);
        User activeA = user(UUID.randomUUID(), "alpha@uom.lk", Role.STUDENT, facultyA, batchA1, true);
        User activeB = user(UUID.randomUUID(), "beta@uom.lk", Role.STUDENT, facultyA, batchA1, true);
        MagicLinkToken pending = pendingToken("gamma@uom.lk", Role.STUDENT, facultyA, batchA1);

        when(userRepository.findWithOrganizationByEmailIgnoreCase(ACTOR_EMAIL)).thenReturn(Optional.of(mainRep));
        when(userRepository.findWithOrganizationByBatch_IdAndRoleInOrderByCreatedAtDesc(eq(batchA1.getId()), anySet()))
                .thenReturn(List.of(activeA, activeB));
        when(magicLinkTokenRepository.findByBatch_IdAndIsUsedFalseAndExpiresAtAfterOrderByCreatedAtDesc(
                eq(batchA1.getId()), any(Instant.class))).thenReturn(List.of(pending));

        var first = rosterAndRepService.getRoster(null, null, null, null, null, "uom", 0, 1, ACTOR_EMAIL);
        assertEquals(3, first.totalElements());
        assertEquals(3, first.totalPages());
        assertEquals(1, first.items().size());
        assertTrue(first.hasNext());

        var last = rosterAndRepService.getRoster(null, null, null, null, null, "uom", 2, 1, ACTOR_EMAIL);
        assertEquals(1, last.items().size());
        assertEquals(2, last.page());
        assertFalse(last.hasNext());
        assertTrue(last.hasPrevious());

        var noMatch = rosterAndRepService.getRoster(null, null, null, null, null,
                "does-not-match", 0, 20, ACTOR_EMAIL);
        assertEquals(0, noMatch.totalElements());
        assertEquals(0, noMatch.items().size());
        assertFalse(noMatch.hasNext());
        assertEquals(0, noMatch.totalPages());
        assertThrows(IllegalArgumentException.class, () ->
                rosterAndRepService.getRoster(null, null, null, null, null, "x", 0, 101, ACTOR_EMAIL));
        assertThrows(IllegalArgumentException.class, () ->
                rosterAndRepService.getRoster(null, null, null, null, null, "x".repeat(201), 0, 20, ACTOR_EMAIL));
    }

    @Test
    void mainRepSearchDoesNotExposeOtherBatchRowsOrTotals() {
        User mainRep = user(UUID.randomUUID(), ACTOR_EMAIL, Role.MAIN_REP, facultyA, batchA1, true);
        User inScope = user(UUID.randomUUID(), "private@uom.lk", Role.STUDENT, facultyA, batchA1, true);
        when(userRepository.findWithOrganizationByEmailIgnoreCase(ACTOR_EMAIL)).thenReturn(Optional.of(mainRep));
        when(userRepository.findWithOrganizationByBatch_IdAndRoleInOrderByCreatedAtDesc(eq(batchA1.getId()), anySet()))
                .thenReturn(List.of(inScope));
        when(magicLinkTokenRepository.findByBatch_IdAndIsUsedFalseAndExpiresAtAfterOrderByCreatedAtDesc(
                eq(batchA1.getId()), any(Instant.class))).thenReturn(List.of());

        var scoped = rosterAndRepService.getRoster(null, null, null, null, null, "private", 0, 20, ACTOR_EMAIL);
        assertEquals(1, scoped.totalElements());
        assertEquals("private@uom.lk", scoped.items().getFirst().email());

        var outOfScopeSearch = rosterAndRepService.getRoster(null, null, null, null, null,
                "other-org-secret", 0, 20, ACTOR_EMAIL);
        assertEquals(0, outOfScopeSearch.totalElements());
        assertEquals(0, outOfScopeSearch.items().size());
        verify(userRepository, times(2)).findWithOrganizationByBatch_IdAndRoleInOrderByCreatedAtDesc(
                eq(batchA1.getId()), anySet());
        verify(userRepository, never()).findWithOrganizationByBatch_IdAndRoleInOrderByCreatedAtDesc(
                eq(batchA2.getId()), anySet());
        verify(magicLinkTokenRepository, never()).findByBatch_IdAndIsUsedFalseAndExpiresAtAfterOrderByCreatedAtDesc(
                eq(batchA2.getId()), any(Instant.class));
    }

    @Test
    void mainRepCannotQueryOtherBatchOrOtherFacultyRoster() {
        User mainRep = user(UUID.randomUUID(), ACTOR_EMAIL, Role.MAIN_REP, facultyA, batchA1, true);
        when(userRepository.findWithOrganizationByEmailIgnoreCase(ACTOR_EMAIL)).thenReturn(Optional.of(mainRep));
        when(batchRepository.findWithOrganizationById(batchA2.getId())).thenReturn(Optional.of(batchA2));
        when(facultyRepository.findById(facultyB.getId())).thenReturn(Optional.of(facultyB));

        assertThrows(AccessDeniedException.class, () ->
                rosterAndRepService.getRoster(null, null, batchA2.getId(), null, null, ACTOR_EMAIL));
        assertThrows(AccessDeniedException.class, () ->
                rosterAndRepService.getRoster(facultyB.getId(), null, null, null, null, ACTOR_EMAIL));
    }

    @Test
    void facultyAdminCannotQueryOtherFacultyRoster() {
        User facultyAdmin = user(UUID.randomUUID(), ACTOR_EMAIL, Role.FACULTY_ADMIN, facultyA, null, true);
        when(userRepository.findWithOrganizationByEmailIgnoreCase(ACTOR_EMAIL)).thenReturn(Optional.of(facultyAdmin));
        when(degreeRepository.findById(degreeB.getId())).thenReturn(Optional.of(degreeB));

        assertThrows(AccessDeniedException.class, () ->
                rosterAndRepService.getRoster(null, degreeB.getId(), null, null, null, ACTOR_EMAIL));
    }

    @Test
    void mainRepCanPromoteStudentAndDemoteSubRepWithinAssignedBatch() {
        User mainRep = user(UUID.randomUUID(), ACTOR_EMAIL, Role.MAIN_REP, facultyA, batchA1, true);
        User student = user(UUID.randomUUID(), "student@uom.lk", Role.STUDENT, facultyA, batchA1, true);

        when(userRepository.findWithOrganizationByEmailIgnoreCase(ACTOR_EMAIL)).thenReturn(Optional.of(mainRep));
        when(userRepository.findWithOrganizationById(student.getId())).thenReturn(Optional.of(student));
        when(userRepository.save(any(User.class))).thenAnswer(call -> call.getArgument(0));

        SubRepStatusResponseDto promoted = rosterAndRepService.promoteToSubRep(student.getId(), ACTOR_EMAIL);
        assertEquals(Role.SUB_REP, promoted.role());
        assertEquals(Role.SUB_REP, student.getRole());

        SubRepStatusResponseDto demoted = rosterAndRepService.demoteFromSubRep(student.getId(), ACTOR_EMAIL);
        assertEquals(Role.STUDENT, demoted.role());
        assertEquals(Role.STUDENT, student.getRole());
    }

    @Test
    void rejectsCrossBatchModificationSelfModificationAndPrivilegeEscalation() {
        User mainRep = user(UUID.randomUUID(), ACTOR_EMAIL, Role.MAIN_REP, facultyA, batchA1, true);
        User otherBatchStudent = user(UUID.randomUUID(), "other@uom.lk", Role.STUDENT, facultyA, batchA2, true);
        User otherMainRep = user(UUID.randomUUID(), "peer@uom.lk", Role.MAIN_REP, facultyA, batchA1, true);
        User facultyAdmin = user(UUID.randomUUID(), "fadmin@uom.lk", Role.FACULTY_ADMIN, facultyA, batchA1, true);
        User unactivated = user(UUID.randomUUID(), "inactive@uom.lk", Role.STUDENT, facultyA, batchA1, false);

        when(userRepository.findWithOrganizationByEmailIgnoreCase(ACTOR_EMAIL)).thenReturn(Optional.of(mainRep));
        when(userRepository.findWithOrganizationById(otherBatchStudent.getId())).thenReturn(Optional.of(otherBatchStudent));
        when(userRepository.findWithOrganizationById(mainRep.getId())).thenReturn(Optional.of(mainRep));
        when(userRepository.findWithOrganizationById(otherMainRep.getId())).thenReturn(Optional.of(otherMainRep));
        when(userRepository.findWithOrganizationById(facultyAdmin.getId())).thenReturn(Optional.of(facultyAdmin));
        when(userRepository.findWithOrganizationById(unactivated.getId())).thenReturn(Optional.of(unactivated));

        assertThrows(AccessDeniedException.class, () ->
                rosterAndRepService.promoteToSubRep(otherBatchStudent.getId(), ACTOR_EMAIL));
        assertThrows(AccessDeniedException.class, () ->
                rosterAndRepService.promoteToSubRep(mainRep.getId(), ACTOR_EMAIL));
        assertThrows(AccessDeniedException.class, () ->
                rosterAndRepService.promoteToSubRep(otherMainRep.getId(), ACTOR_EMAIL));
        assertThrows(AccessDeniedException.class, () ->
                rosterAndRepService.demoteFromSubRep(facultyAdmin.getId(), ACTOR_EMAIL));
        assertThrows(InvalidOperationException.class, () ->
                rosterAndRepService.promoteToSubRep(unactivated.getId(), ACTOR_EMAIL));

        verify(userRepository, never()).save(any());
    }

    private User user(UUID id, String email, Role role, Faculty faculty, Batch batch, boolean activated) {
        User u = new User();
        u.setId(id);
        u.setEmail(email);
        u.setFirstName("Test");
        u.setLastName("User");
        u.setRole(role);
        u.setFaculty(faculty);
        u.setDegree(batch != null ? batch.getDegree() : null);
        u.setBatch(batch);
        u.setActivated(activated);
        return u;
    }

    private MagicLinkToken pendingToken(String email, Role role, Faculty faculty, Batch batch) {
        MagicLinkToken token = new MagicLinkToken();
        token.setId(UUID.randomUUID());
        token.setEmail(email);
        token.setAssignedRole(role);
        token.setFaculty(faculty);
        token.setBatch(batch);
        token.setExpiresAt(Instant.now().plusSeconds(3600));
        token.setUsed(false);
        return token;
    }
}
