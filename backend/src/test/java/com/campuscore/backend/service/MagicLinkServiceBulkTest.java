package com.campuscore.backend.service;

import com.campuscore.backend.config.MagicLinkProperties;
import com.campuscore.backend.dto.BulkInviteItemStatus;
import com.campuscore.backend.dto.BulkInviteStudentsRequest;
import com.campuscore.backend.dto.BulkInviteStudentsResponse;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.MagicLinkToken;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.exception.InvalidOperationException;
import com.campuscore.backend.exception.RateLimitExceededException;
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
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.AccessDeniedException;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.slf4j.LoggerFactory;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class MagicLinkServiceBulkTest {

    private static final String ACTOR_EMAIL = "mainrep@uom.lk";

    @Mock private MagicLinkTokenRepository magicLinkTokenRepository;
    @Mock private FacultyRepository facultyRepository;
    @Mock private BatchRepository batchRepository;
    @Mock private UserRepository userRepository;
    @Mock private JavaMailSender mailSender;

    private MagicLinkProperties properties;
    private InvitationRateLimiter rateLimiter;
    private MagicLinkService magicLinkService;

    private Faculty faculty;
    private Faculty otherFaculty;
    private Batch batch;
    private Batch otherBatchInSameFaculty;
    private Batch otherFacultyBatch;

    @BeforeEach
    void setUp() {
        properties = new MagicLinkProperties();
        properties.setBaseUrl("https://campus.example");
        properties.setAllowedEmailDomains(List.of("uom.lk"));
        properties.setRateLimitMaxInvitations(5);
        properties.setRateLimitWindowSeconds(60);
        properties.setMaxBulkBatchSize(50);

        rateLimiter = new InvitationRateLimiter(properties, Clock.fixed(Instant.parse("2026-11-28T12:00:00Z"), ZoneOffset.UTC));
        magicLinkService = new MagicLinkService(
                magicLinkTokenRepository, facultyRepository, batchRepository,
                userRepository, mailSender, properties, rateLimiter
        );

        faculty = new Faculty(UUID.randomUUID(), "Faculty of Engineering");
        otherFaculty = new Faculty(UUID.randomUUID(), "Faculty of Architecture");
        Degree degree = new Degree(UUID.randomUUID(), "Computer Science & Engineering", faculty);
        Degree otherDegree = new Degree(UUID.randomUUID(), "Town & Country Planning", otherFaculty);
        batch = new Batch(UUID.randomUUID(), "Batch 24", "2024", degree);
        otherBatchInSameFaculty = new Batch(UUID.randomUUID(), "Batch 25", "2025", degree);
        otherFacultyBatch = new Batch(UUID.randomUUID(), "Arch 24", "2024", otherDegree);

        lenient().when(mailSender.createMimeMessage()).thenAnswer(ignored -> new MimeMessage((Session) null));
        lenient().when(magicLinkTokenRepository.save(any(MagicLinkToken.class)))
                .thenAnswer(call -> call.getArgument(0));
    }

    @Test
    void bulkInviteStudentsReportsPartialSuccessSkipsAndFailures() {
        authorize(Role.MAIN_REP, faculty, batch);
        when(facultyRepository.findById(faculty.getId())).thenReturn(Optional.of(faculty));
        when(batchRepository.findWithOrganizationById(batch.getId())).thenReturn(Optional.of(batch));

        when(userRepository.existsByEmailIgnoreCase("alice@uom.lk")).thenReturn(false);
        when(userRepository.existsByEmailIgnoreCase("registered@uom.lk")).thenReturn(true);
        when(userRepository.existsByEmailIgnoreCase("pending@uom.lk")).thenReturn(false);
        when(userRepository.existsByEmailIgnoreCase("bob@cse.uom.lk")).thenReturn(false);
        lenient().when(userRepository.existsByEmailIgnoreCaseAndFaculty_IdAndBatch_Id(
                eq("registered@uom.lk"), eq(faculty.getId()), eq(batch.getId()))).thenReturn(true);

        when(magicLinkTokenRepository.existsByEmailIgnoreCaseAndIsUsedFalseAndExpiresAtAfter(eq("alice@uom.lk"), any()))
                .thenReturn(false);
        when(magicLinkTokenRepository.existsByEmailIgnoreCaseAndIsUsedFalseAndExpiresAtAfter(eq("pending@uom.lk"), any()))
                .thenReturn(true);
        lenient().when(magicLinkTokenRepository.existsByEmailIgnoreCaseAndBatch_IdAndIsUsedFalseAndExpiresAtAfter(
                eq("pending@uom.lk"), eq(batch.getId()), any())).thenReturn(true);
        when(magicLinkTokenRepository.existsByEmailIgnoreCaseAndIsUsedFalseAndExpiresAtAfter(eq("bob@cse.uom.lk"), any()))
                .thenReturn(false);

        BulkInviteStudentsRequest request = bulkRequest(faculty.getId(), batch.getId(), List.of(
                "  ALICE@UOM.LK ",
                "not-an-email",
                "personal@gmail.com",
                "alice@uom.lk",
                "registered@uom.lk",
                "pending@uom.lk",
                "bob@cse.uom.lk"
        ));

        BulkInviteStudentsResponse response = magicLinkService.bulkInviteStudents(request, ACTOR_EMAIL);

        assertEquals(7, response.totalRequested());
        assertEquals(2, response.sentCount());
        assertEquals(3, response.skippedCount());
        assertEquals(2, response.failedCount());

        assertEquals(BulkInviteItemStatus.SENT, response.results().get(0).status());
        assertEquals("alice@uom.lk", response.results().get(0).email());
        assertEquals(BulkInviteItemStatus.FAILED_INVALID_EMAIL, response.results().get(1).status());
        assertEquals(BulkInviteItemStatus.FAILED_INVALID_EMAIL, response.results().get(2).status());
        assertEquals(BulkInviteItemStatus.SKIPPED_DUPLICATE_IN_REQUEST, response.results().get(3).status());
        assertEquals(BulkInviteItemStatus.SKIPPED_ALREADY_REGISTERED, response.results().get(4).status());
        assertEquals(BulkInviteItemStatus.SKIPPED_PENDING_INVITATION, response.results().get(5).status());
        assertEquals(BulkInviteItemStatus.SENT, response.results().get(6).status());

        ArgumentCaptor<MagicLinkToken> tokenCaptor = ArgumentCaptor.forClass(MagicLinkToken.class);
        verify(magicLinkTokenRepository, times(2)).save(tokenCaptor.capture());
        verify(mailSender, times(2)).send(any(MimeMessage.class));

        for (MagicLinkToken token : tokenCaptor.getAllValues()) {
            assertEquals(Role.STUDENT, token.getAssignedRole());
            assertEquals(faculty, token.getFaculty());
            assertEquals(batch, token.getBatch());
            assertFalse(token.isUsed());
            assertTrue(token.getExpiresAt().isAfter(Instant.now().plusSeconds(47 * 3600)));
            assertEquals(SecurityUtils.hashToken(token.getRawToken()), token.getTokenHash());
            assertNotEquals(token.getRawToken(), token.getTokenHash());
        }
    }

    @Test
    void bulkInviteCleansUpTokenAndContinuesWhenSingleMailDeliveryFails() {
        authorize(Role.FACULTY_ADMIN, faculty, null);
        when(facultyRepository.findById(faculty.getId())).thenReturn(Optional.of(faculty));
        when(batchRepository.findWithOrganizationById(batch.getId())).thenReturn(Optional.of(batch));
        doThrow(new MailSendException("SMTP down"))
                .doNothing()
                .when(mailSender).send(any(MimeMessage.class));

        BulkInviteStudentsResponse response = magicLinkService.bulkInviteStudents(
                bulkRequest(faculty.getId(), batch.getId(), List.of("first@uom.lk", "second@uom.lk")),
                ACTOR_EMAIL
        );

        assertEquals(1, response.sentCount());
        assertEquals(0, response.skippedCount());
        assertEquals(1, response.failedCount());
        assertEquals(BulkInviteItemStatus.FAILED_DELIVERY, response.results().get(0).status());
        assertEquals(BulkInviteItemStatus.SENT, response.results().get(1).status());
        verify(magicLinkTokenRepository, times(1)).delete(any(MagicLinkToken.class));
    }

    @Test
    void bulkInviteEnforcesRateLimitPartiallyThenThrowsWhenExhausted() {
        properties.setRateLimitMaxInvitations(2);
        authorize(Role.SYSTEM_ADMIN, null, null);
        when(facultyRepository.findById(faculty.getId())).thenReturn(Optional.of(faculty));
        when(batchRepository.findWithOrganizationById(batch.getId())).thenReturn(Optional.of(batch));

        BulkInviteStudentsResponse firstResponse = magicLinkService.bulkInviteStudents(
                bulkRequest(faculty.getId(), batch.getId(), List.of("s1@uom.lk", "s2@uom.lk", "s3@uom.lk")),
                ACTOR_EMAIL
        );

        assertEquals(2, firstResponse.sentCount());
        assertEquals(1, firstResponse.failedCount());
        assertEquals(BulkInviteItemStatus.FAILED_RATE_LIMITED, firstResponse.results().get(2).status());

        assertThrows(RateLimitExceededException.class, () -> magicLinkService.bulkInviteStudents(
                bulkRequest(faculty.getId(), batch.getId(), List.of("s4@uom.lk")),
                ACTOR_EMAIL
        ));
    }

    @Test
    void bulkInviteRejectsMoreThanFiftyEntries() {
        authorize(Role.SYSTEM_ADMIN, null, null);
        when(facultyRepository.findById(faculty.getId())).thenReturn(Optional.of(faculty));
        when(batchRepository.findWithOrganizationById(batch.getId())).thenReturn(Optional.of(batch));
        List<String> emails = IntStream.range(0, 51)
                .mapToObj(index -> "student" + index + "@uom.lk")
                .toList();

        assertThrows(InvalidOperationException.class, () -> magicLinkService.bulkInviteStudents(
                bulkRequest(faculty.getId(), batch.getId(), emails), ACTOR_EMAIL));
        verifyNoInteractions(magicLinkTokenRepository, mailSender);
    }

    @Test
    void concurrentDuplicateInviteIsSkippedAfterDatabaseUniqueConflict() {
        authorize(Role.MAIN_REP, faculty, batch);
        when(facultyRepository.findById(faculty.getId())).thenReturn(Optional.of(faculty));
        when(batchRepository.findWithOrganizationById(batch.getId())).thenReturn(Optional.of(batch));
        when(userRepository.existsByEmailIgnoreCase("race@uom.lk")).thenReturn(false);
        when(magicLinkTokenRepository.existsByEmailIgnoreCaseAndIsUsedFalseAndExpiresAtAfter(
                eq("race@uom.lk"), any())).thenReturn(false, false, true);
        lenient().when(magicLinkTokenRepository.existsByEmailIgnoreCaseAndBatch_IdAndIsUsedFalseAndExpiresAtAfter(
                eq("race@uom.lk"), eq(batch.getId()), any())).thenReturn(true);
        when(magicLinkTokenRepository.save(any(MagicLinkToken.class)))
                .thenThrow(new DataIntegrityViolationException(
                        "duplicate key for race@uom.lk token=synthetic-token-123"));

        Logger logger = (Logger) LoggerFactory.getLogger(MagicLinkService.class);
        ListAppender<ILoggingEvent> captured = new ListAppender<>();
        captured.start();
        logger.addAppender(captured);
        BulkInviteStudentsResponse response;
        try {
            response = magicLinkService.bulkInviteStudents(
                    bulkRequest(faculty.getId(), batch.getId(), List.of("race@uom.lk")), ACTOR_EMAIL);
        } finally {
            logger.detachAppender(captured);
            captured.stop();
        }

        assertEquals(0, response.sentCount());
        assertEquals(1, response.skippedCount());
        assertEquals(BulkInviteItemStatus.SKIPPED_PENDING_INVITATION, response.results().get(0).status());
        String diagnostics = captured.list.stream().map(ILoggingEvent::getFormattedMessage)
                .reduce("", (left, right) -> left + "\n" + right);
        assertFalse(diagnostics.contains("race@uom.lk"));
        assertFalse(diagnostics.contains("synthetic-token-123"));
        verify(mailSender, never()).send(any(MimeMessage.class));
    }

    @Test
    void outOfScopeRegisteredOrPendingAccountIsRedacted() {
        authorize(Role.MAIN_REP, faculty, batch);
        when(facultyRepository.findById(faculty.getId())).thenReturn(Optional.of(faculty));
        when(batchRepository.findWithOrganizationById(batch.getId())).thenReturn(Optional.of(batch));
        when(userRepository.existsByEmailIgnoreCase("registered-other@uom.lk")).thenReturn(true);
        when(userRepository.existsByEmailIgnoreCaseAndFaculty_IdAndBatch_Id(
                eq("registered-other@uom.lk"), eq(faculty.getId()), eq(batch.getId()))).thenReturn(false);
        when(magicLinkTokenRepository.existsByEmailIgnoreCaseAndIsUsedFalseAndExpiresAtAfter(
                eq("pending-other@uom.lk"), any())).thenReturn(true);
        when(magicLinkTokenRepository.existsByEmailIgnoreCaseAndBatch_IdAndIsUsedFalseAndExpiresAtAfter(
                eq("pending-other@uom.lk"), eq(batch.getId()), any())).thenReturn(false);

        BulkInviteStudentsResponse response = magicLinkService.bulkInviteStudents(
                bulkRequest(faculty.getId(), batch.getId(),
                        List.of("registered-other@uom.lk", "pending-other@uom.lk")),
                ACTOR_EMAIL);

        assertEquals(0, response.sentCount());
        assertEquals(2, response.failedCount());
        for (var item : response.results()) {
            assertEquals(BulkInviteItemStatus.FAILED_DELIVERY, item.status());
            assertFalse(item.message().toLowerCase(Locale.ROOT).contains("registered"));
            assertFalse(item.message().toLowerCase(Locale.ROOT).contains("pending"));
        }
        verify(mailSender, never()).send(any(MimeMessage.class));
    }

    @Test
    void rejectsUnauthorizedRolesAndCrossBatchOrCrossFacultyScopes() {
        // Sub Rep cannot bulk invite
        authorize(Role.SUB_REP, faculty, batch);
        assertThrows(AccessDeniedException.class, () -> magicLinkService.bulkInviteStudents(
                bulkRequest(faculty.getId(), batch.getId(), List.of("s1@uom.lk")), ACTOR_EMAIL));

        // Main Rep cannot invite into a different batch in the same faculty
        authorize(Role.MAIN_REP, faculty, batch);
        when(facultyRepository.findById(faculty.getId())).thenReturn(Optional.of(faculty));
        when(batchRepository.findWithOrganizationById(otherBatchInSameFaculty.getId()))
                .thenReturn(Optional.of(otherBatchInSameFaculty));
        assertThrows(AccessDeniedException.class, () -> magicLinkService.bulkInviteStudents(
                bulkRequest(faculty.getId(), otherBatchInSameFaculty.getId(), List.of("s1@uom.lk")), ACTOR_EMAIL));

        // Faculty Admin cannot invite into another faculty
        authorize(Role.FACULTY_ADMIN, faculty, null);
        when(facultyRepository.findById(otherFaculty.getId())).thenReturn(Optional.of(otherFaculty));
        when(batchRepository.findWithOrganizationById(otherFacultyBatch.getId()))
                .thenReturn(Optional.of(otherFacultyBatch));
        assertThrows(AccessDeniedException.class, () -> magicLinkService.bulkInviteStudents(
                bulkRequest(otherFaculty.getId(), otherFacultyBatch.getId(), List.of("s1@uom.lk")), ACTOR_EMAIL));

        // Batch must belong to the requested faculty
        authorize(Role.SYSTEM_ADMIN, null, null);
        when(batchRepository.findWithOrganizationById(otherFacultyBatch.getId()))
                .thenReturn(Optional.of(otherFacultyBatch));
        assertThrows(AccessDeniedException.class, () -> magicLinkService.bulkInviteStudents(
                bulkRequest(faculty.getId(), otherFacultyBatch.getId(), List.of("s1@uom.lk")), ACTOR_EMAIL));

        verifyNoInteractions(magicLinkTokenRepository, mailSender);
    }

    private void authorize(Role role, Faculty assignedFaculty, Batch assignedBatch) {
        User actor = new User();
        actor.setEmail(ACTOR_EMAIL);
        actor.setRole(role);
        actor.setFaculty(assignedFaculty);
        actor.setBatch(assignedBatch);
        when(userRepository.findWithOrganizationByEmailIgnoreCase(ACTOR_EMAIL)).thenReturn(Optional.of(actor));
    }

    private BulkInviteStudentsRequest bulkRequest(UUID facultyId, UUID batchId, List<String> emails) {
        BulkInviteStudentsRequest request = new BulkInviteStudentsRequest();
        request.setFacultyId(facultyId);
        request.setBatchId(batchId);
        request.setEmails(emails);
        return request;
    }
}
