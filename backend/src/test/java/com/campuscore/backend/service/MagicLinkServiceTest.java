package com.campuscore.backend.service;

import com.campuscore.backend.config.MagicLinkProperties;
import com.campuscore.backend.dto.AppointRepRequest;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.MagicLinkToken;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.repository.BatchRepository;
import com.campuscore.backend.repository.FacultyRepository;
import com.campuscore.backend.repository.MagicLinkTokenRepository;
import com.campuscore.backend.repository.UserRepository;
import com.campuscore.backend.util.SecurityUtils;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.mail.javamail.JavaMailSender;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class MagicLinkServiceTest {

    private static final String ACTOR_EMAIL = "manager@university.edu";

    @Mock private MagicLinkTokenRepository magicLinkTokenRepository;
    @Mock private FacultyRepository facultyRepository;
    @Mock private BatchRepository batchRepository;
    @Mock private UserRepository userRepository;
    @Mock private JavaMailSender mailSender;
    @Mock private MagicLinkProperties magicLinkProperties;
    @InjectMocks private MagicLinkService magicLinkService;

    private Faculty faculty;
    private Faculty otherFaculty;
    private Batch batch;
    private Batch otherBatch;

    @BeforeEach
    void setUp() {
        faculty = new Faculty(UUID.randomUUID(), "Faculty of Computing");
        otherFaculty = new Faculty(UUID.randomUUID(), "Faculty of Science");
        Degree degree = new Degree(UUID.randomUUID(), "Software Engineering", faculty);
        Degree otherDegree = new Degree(UUID.randomUUID(), "Physics", otherFaculty);
        batch = new Batch(UUID.randomUUID(), "2025 Intake", "2025", degree);
        otherBatch = new Batch(UUID.randomUUID(), "2025 Science", "2025", otherDegree);

        lenient().when(magicLinkProperties.getBaseUrl()).thenReturn("http://localhost:3000");
        lenient().when(mailSender.createMimeMessage()).thenReturn(new MimeMessage((Session) null));
    }

    @Test
    void facultyAdminCanInviteMainRepInOwnFacultyAndBatch() {
        authorize(Role.FACULTY_ADMIN, faculty, null);
        when(facultyRepository.findById(faculty.getId())).thenReturn(Optional.of(faculty));
        when(batchRepository.findById(batch.getId())).thenReturn(Optional.of(batch));
        AppointRepRequest request = request("MainRep@University.Edu", Role.MAIN_REP, faculty, batch);

        magicLinkService.generateAndSendMagicLink(request, ACTOR_EMAIL);

        MagicLinkToken token = savedToken();
        assertEquals("mainrep@university.edu", token.getEmail());
        assertEquals(Role.MAIN_REP, token.getAssignedRole());
        assertEquals(faculty, token.getFaculty());
        assertEquals(batch, token.getBatch());
        assertFalse(token.isUsed());
        assertEquals(SecurityUtils.hashToken(token.getRawToken()), token.getTokenHash());
        assertNotEquals(token.getRawToken(), token.getTokenHash());
        verify(mailSender).send(any(MimeMessage.class));
    }

    @Test
    void mainRepCanAppointSubRepOnlyInAssignedBatch() {
        authorize(Role.MAIN_REP, faculty, batch);
        when(facultyRepository.findById(faculty.getId())).thenReturn(Optional.of(faculty));
        when(batchRepository.findById(batch.getId())).thenReturn(Optional.of(batch));
        when(userRepository.existsByEmailIgnoreCaseAndRoleAndBatch_Id(
                "subrep@university.edu", Role.STUDENT, batch.getId())).thenReturn(true);

        magicLinkService.generateAndSendMagicLink(
                request("subrep@university.edu", Role.SUB_REP, faculty, batch), ACTOR_EMAIL);

        assertEquals(Role.SUB_REP, savedToken().getAssignedRole());
    }

    @Test
    void facultyAdminCannotAppointRepUsingAnotherFacultyBatch() {
        authorize(Role.FACULTY_ADMIN, faculty, null);
        when(facultyRepository.findById(otherFaculty.getId())).thenReturn(Optional.of(otherFaculty));
        when(batchRepository.findById(batch.getId())).thenReturn(Optional.of(batch));

        assertThrows(AccessDeniedException.class, () -> magicLinkService.generateAndSendMagicLink(
                request("rep@university.edu", Role.MAIN_REP, otherFaculty, batch), ACTOR_EMAIL));
        verifyNoInteractions(magicLinkTokenRepository, mailSender);
    }

    @Test
    void mainRepAppointmentRequiresBatch() {
        authorize(Role.FACULTY_ADMIN, faculty, null);
        when(facultyRepository.findById(faculty.getId())).thenReturn(Optional.of(faculty));

        assertThrows(AccessDeniedException.class, () -> magicLinkService.generateAndSendMagicLink(
                request("rep@university.edu", Role.MAIN_REP, faculty, null), ACTOR_EMAIL));
        verifyNoInteractions(magicLinkTokenRepository, mailSender);
    }

    @Test
    void mainRepCannotAppointSubRepToAnotherBatch() {
        authorize(Role.MAIN_REP, faculty, batch);
        when(facultyRepository.findById(otherFaculty.getId())).thenReturn(Optional.of(otherFaculty));
        when(batchRepository.findById(otherBatch.getId())).thenReturn(Optional.of(otherBatch));

        assertThrows(AccessDeniedException.class, () -> magicLinkService.generateAndSendMagicLink(
                request("subrep@university.edu", Role.SUB_REP, otherFaculty, otherBatch), ACTOR_EMAIL));
        verifyNoInteractions(magicLinkTokenRepository, mailSender);
    }

    @Test
    void mainRepCannotAppointSomeoneWhoIsNotAStudentInTheirBatch() {
        authorize(Role.MAIN_REP, faculty, batch);
        when(facultyRepository.findById(faculty.getId())).thenReturn(Optional.of(faculty));
        when(batchRepository.findById(batch.getId())).thenReturn(Optional.of(batch));
        when(userRepository.existsByEmailIgnoreCaseAndRoleAndBatch_Id(
                "outsider@university.edu", Role.STUDENT, batch.getId())).thenReturn(false);

        assertThrows(AccessDeniedException.class, () -> magicLinkService.generateAndSendMagicLink(
                request("outsider@university.edu", Role.SUB_REP, faculty, batch), ACTOR_EMAIL));
        verifyNoInteractions(magicLinkTokenRepository, mailSender);
    }

    @Test
    void mainRepStudentInvitationUsesAssignedBatch() {
        authorize(Role.MAIN_REP, faculty, batch);
        when(facultyRepository.findById(faculty.getId())).thenReturn(Optional.of(faculty));
        when(batchRepository.findById(batch.getId())).thenReturn(Optional.of(batch));

        magicLinkService.generateAndSendStudentInvitation(
                request("student@university.edu", Role.STUDENT, faculty, batch), ACTOR_EMAIL);

        MagicLinkToken token = savedToken();
        assertEquals(Role.STUDENT, token.getAssignedRole());
        assertEquals(batch, token.getBatch());
        assertEquals(faculty, token.getFaculty());
    }

    @Test
    void onlySystemAdminCanAppointFacultyAdmin() {
        authorize(Role.SYSTEM_ADMIN, null, null);
        when(facultyRepository.findById(faculty.getId())).thenReturn(Optional.of(faculty));

        magicLinkService.generateAndSendFacultyAdminInvitation(
                request("facultyadmin@university.edu", Role.FACULTY_ADMIN, faculty, null), ACTOR_EMAIL);

        MagicLinkToken token = savedToken();
        assertEquals(Role.FACULTY_ADMIN, token.getAssignedRole());
        assertEquals(faculty, token.getFaculty());
        assertNull(token.getBatch());
    }

    private void authorize(Role role, Faculty assignedFaculty, Batch assignedBatch) {
        User actor = new User();
        actor.setEmail(ACTOR_EMAIL);
        actor.setRole(role);
        actor.setFaculty(assignedFaculty);
        actor.setBatch(assignedBatch);
        when(userRepository.findWithOrganizationByEmailIgnoreCase(ACTOR_EMAIL)).thenReturn(Optional.of(actor));
    }

    private AppointRepRequest request(String email, Role role, Faculty selectedFaculty, Batch selectedBatch) {
        AppointRepRequest request = new AppointRepRequest();
        request.setEmail(email);
        request.setRole(role);
        request.setFacultyId(selectedFaculty.getId());
        request.setBatchId(selectedBatch != null ? selectedBatch.getId() : null);
        return request;
    }

    private MagicLinkToken savedToken() {
        ArgumentCaptor<MagicLinkToken> captor = ArgumentCaptor.forClass(MagicLinkToken.class);
        verify(magicLinkTokenRepository).save(captor.capture());
        return captor.getValue();
    }
}
