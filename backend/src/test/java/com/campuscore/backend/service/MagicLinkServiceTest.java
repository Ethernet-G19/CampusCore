package com.campuscore.backend.service;

import com.campuscore.backend.config.MagicLinkProperties;
import com.campuscore.backend.dto.AppointRepRequest;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.MagicLinkToken;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.repository.BatchRepository;
import com.campuscore.backend.repository.FacultyRepository;
import com.campuscore.backend.repository.MagicLinkTokenRepository;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mail.javamail.JavaMailSender;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class MagicLinkServiceTest {

    @Mock
    private MagicLinkTokenRepository magicLinkTokenRepository;

    @Mock
    private FacultyRepository facultyRepository;

    @Mock
    private BatchRepository batchRepository;

    @Mock
    private JavaMailSender mailSender;

    @Mock
    private MagicLinkProperties magicLinkProperties;

    @InjectMocks
    private MagicLinkService magicLinkService;

    private UUID facultyId;
    private UUID batchId;
    private Faculty faculty;
    private Batch batch;

    @BeforeEach
    void setUp() {
        facultyId = UUID.randomUUID();
        batchId = UUID.randomUUID();
        faculty = new Faculty(facultyId, "Faculty of Computing");
        batch = new Batch(batchId, "2024 Intake", "2024", null);
    }

    @Test
    @DisplayName("Successfully generate and send magic link for MAIN_REP")
    void generateAndSendMagicLink_MainRep_Success() {
        AppointRepRequest request = new AppointRepRequest();
        request.setEmail("mainrep@university.edu");
        request.setRole(Role.MAIN_REP);
        request.setFacultyId(facultyId);

        when(facultyRepository.findById(facultyId)).thenReturn(Optional.of(faculty));
        when(magicLinkProperties.getBaseUrl()).thenReturn("http://localhost:3000");

        MimeMessage mimeMessage = new MimeMessage((Session) null);
        when(mailSender.createMimeMessage()).thenReturn(mimeMessage);

        magicLinkService.generateAndSendMagicLink(request);

        ArgumentCaptor<MagicLinkToken> tokenCaptor = ArgumentCaptor.forClass(MagicLinkToken.class);
        verify(magicLinkTokenRepository).save(tokenCaptor.capture());

        MagicLinkToken savedToken = tokenCaptor.getValue();
        assertEquals("mainrep@university.edu", savedToken.getEmail());
        assertEquals(Role.MAIN_REP, savedToken.getAssignedRole());
        assertEquals(faculty, savedToken.getFaculty());
        assertNull(savedToken.getBatch());
        assertFalse(savedToken.isUsed());
        assertEquals(com.campuscore.backend.util.SecurityUtils.hashToken(savedToken.getRawToken()), savedToken.getToken());
        assertNotEquals(savedToken.getRawToken(), savedToken.getToken());

        verify(mailSender).send(any(MimeMessage.class));
    }

    @Test
    @DisplayName("Successfully generate and send magic link for SUB_REP with batch")
    void generateAndSendMagicLink_SubRep_Success() {
        AppointRepRequest request = new AppointRepRequest();
        request.setEmail("subrep@university.edu");
        request.setRole(Role.SUB_REP);
        request.setFacultyId(facultyId);
        request.setBatchId(batchId);

        when(facultyRepository.findById(facultyId)).thenReturn(Optional.of(faculty));
        when(batchRepository.findById(batchId)).thenReturn(Optional.of(batch));
        when(magicLinkProperties.getBaseUrl()).thenReturn("http://localhost:3000");

        MimeMessage mimeMessage = new MimeMessage((Session) null);
        when(mailSender.createMimeMessage()).thenReturn(mimeMessage);

        magicLinkService.generateAndSendMagicLink(request);

        ArgumentCaptor<MagicLinkToken> tokenCaptor = ArgumentCaptor.forClass(MagicLinkToken.class);
        verify(magicLinkTokenRepository).save(tokenCaptor.capture());

        MagicLinkToken savedToken = tokenCaptor.getValue();
        assertEquals("subrep@university.edu", savedToken.getEmail());
        assertEquals(Role.SUB_REP, savedToken.getAssignedRole());
        assertEquals(faculty, savedToken.getFaculty());
        assertEquals(batch, savedToken.getBatch());
        assertFalse(savedToken.isUsed());

        verify(mailSender).send(any(MimeMessage.class));
    }

    @Test
    @DisplayName("SUB_REP requires batchId - throws IllegalArgumentException if missing")
    void generateAndSendMagicLink_SubRepWithoutBatch_ThrowsException() {
        AppointRepRequest request = new AppointRepRequest();
        request.setEmail("subrep@university.edu");
        request.setRole(Role.SUB_REP);
        request.setFacultyId(facultyId);
        request.setBatchId(null);

        when(facultyRepository.findById(facultyId)).thenReturn(Optional.of(faculty));

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> magicLinkService.generateAndSendMagicLink(request));

        assertTrue(ex.getMessage().contains("SUB_REP role requires a batchId"));
        verifyNoInteractions(magicLinkTokenRepository);
        verifyNoInteractions(mailSender);
    }

    @Test
    @DisplayName("Reject non-rep roles like STUDENT or SYSTEM_ADMIN")
    void generateAndSendMagicLink_InvalidRole_ThrowsException() {
        AppointRepRequest request = new AppointRepRequest();
        request.setEmail("student@university.edu");
        request.setRole(Role.STUDENT);
        request.setFacultyId(facultyId);

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> magicLinkService.generateAndSendMagicLink(request));

        assertTrue(ex.getMessage().contains("Only MAIN_REP or SUB_REP"));
        verifyNoInteractions(magicLinkTokenRepository);
        verifyNoInteractions(mailSender);
    }

    @Test
    @DisplayName("Faculty not found - throws IllegalArgumentException")
    void generateAndSendMagicLink_FacultyNotFound_ThrowsException() {
        AppointRepRequest request = new AppointRepRequest();
        request.setEmail("rep@university.edu");
        request.setRole(Role.MAIN_REP);
        request.setFacultyId(facultyId);

        when(facultyRepository.findById(facultyId)).thenReturn(Optional.empty());

        assertThrows(IllegalArgumentException.class,
                () -> magicLinkService.generateAndSendMagicLink(request));

        verifyNoInteractions(magicLinkTokenRepository);
        verifyNoInteractions(mailSender);
    }
}

