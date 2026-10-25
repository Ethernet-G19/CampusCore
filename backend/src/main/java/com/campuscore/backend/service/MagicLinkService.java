package com.campuscore.backend.service;

import com.campuscore.backend.config.MagicLinkProperties;
import com.campuscore.backend.dto.AppointRepRequest;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.MagicLinkToken;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.exception.ResourceNotFoundException;
import com.campuscore.backend.repository.BatchRepository;
import com.campuscore.backend.repository.FacultyRepository;
import com.campuscore.backend.repository.MagicLinkTokenRepository;
import com.campuscore.backend.repository.UserRepository;
import com.campuscore.backend.util.SecurityUtils;
import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Locale;
import java.util.UUID;

@Service
public class MagicLinkService {

    private static final long MAGIC_LINK_EXPIRY_HOURS = 48L;

    @Value("${spring.mail.username:no-reply@campuscore.com}")
    private String fromAddress = "no-reply@campuscore.com";

    private final MagicLinkTokenRepository magicLinkTokenRepository;
    private final FacultyRepository facultyRepository;
    private final BatchRepository batchRepository;
    private final UserRepository userRepository;
    private final JavaMailSender mailSender;
    private final MagicLinkProperties magicLinkProperties;

    public MagicLinkService(MagicLinkTokenRepository magicLinkTokenRepository,
                            FacultyRepository facultyRepository,
                            BatchRepository batchRepository,
                            UserRepository userRepository,
                            JavaMailSender mailSender,
                            MagicLinkProperties magicLinkProperties) {
        this.magicLinkTokenRepository = magicLinkTokenRepository;
        this.facultyRepository = facultyRepository;
        this.batchRepository = batchRepository;
        this.userRepository = userRepository;
        this.mailSender = mailSender;
        this.magicLinkProperties = magicLinkProperties;
    }

    @Transactional
    public void generateAndSendMagicLink(AppointRepRequest request, String actorEmail) {
        User actor = loadActor(actorEmail);
        Role targetRole = request.getRole();
        if (targetRole != Role.MAIN_REP && targetRole != Role.SUB_REP) {
            throw new AccessDeniedException("This endpoint only appoints Main Reps and Sub Reps.");
        }

        if ((targetRole == Role.MAIN_REP && actor.getRole() != Role.FACULTY_ADMIN)
                || (targetRole == Role.SUB_REP && actor.getRole() != Role.MAIN_REP)) {
            throw new AccessDeniedException("Your role cannot appoint the requested representative.");
        }

        Faculty faculty = findFaculty(request.getFacultyId());
        Batch batch = findBatch(request.getBatchId());
        requireBatchBelongsToFaculty(batch, faculty);
        requireFacultyMembership(actor, faculty);

        if (targetRole == Role.SUB_REP
                && (actor.getBatch() == null || !actor.getBatch().getId().equals(batch.getId()))) {
            throw new AccessDeniedException("Main Reps can appoint Sub Reps only in their assigned batch.");
        }
        if (targetRole == Role.SUB_REP
                && !userRepository.existsByEmailIgnoreCaseAndRoleAndBatch_Id(
                request.getEmail().trim(), Role.STUDENT, batch.getId())) {
            throw new AccessDeniedException("Sub Reps must be selected from students in your assigned batch.");
        }

        createAndSend(request.getEmail(), targetRole, faculty, batch);
    }

    @Transactional
    public void generateAndSendFacultyAdminInvitation(AppointRepRequest request, String actorEmail) {
        User actor = loadActor(actorEmail);
        if (actor.getRole() != Role.SYSTEM_ADMIN) {
            throw new AccessDeniedException("Only System Admins can appoint Faculty Admins.");
        }
        if (request.getRole() != Role.FACULTY_ADMIN) {
            throw new AccessDeniedException("This endpoint only appoints Faculty Admins.");
        }
        if (request.getBatchId() != null) {
            throw new AccessDeniedException("Faculty Admin invitations cannot be assigned to a batch.");
        }

        Faculty faculty = findFaculty(request.getFacultyId());
        createAndSend(request.getEmail(), Role.FACULTY_ADMIN, faculty, null);
    }

    @Transactional
    public void generateAndSendStudentInvitation(AppointRepRequest request, String actorEmail) {
        User actor = loadActor(actorEmail);
        if (actor.getRole() != Role.MAIN_REP || request.getRole() != Role.STUDENT) {
            throw new AccessDeniedException("Only Main Reps can invite students.");
        }

        Faculty faculty = findFaculty(request.getFacultyId());
        Batch batch = findBatch(request.getBatchId());
        requireBatchBelongsToFaculty(batch, faculty);
        requireFacultyMembership(actor, faculty);
        if (actor.getBatch() == null || !actor.getBatch().getId().equals(batch.getId())) {
            throw new AccessDeniedException("Student invitations must use your assigned batch.");
        }

        createAndSend(request.getEmail(), Role.STUDENT, faculty, batch);
    }

    private User loadActor(String email) {
        return userRepository.findWithOrganizationByEmailIgnoreCase(email)
                .orElseThrow(() -> new AccessDeniedException("Authenticated account was not found."));
    }

    private Faculty findFaculty(UUID facultyId) {
        return facultyRepository.findById(facultyId)
                .orElseThrow(() -> new ResourceNotFoundException("Faculty not found with ID: " + facultyId));
    }

    private Batch findBatch(UUID batchId) {
        if (batchId == null) {
            throw new AccessDeniedException("A valid batch is required for this invitation.");
        }
        return batchRepository.findById(batchId)
                .orElseThrow(() -> new ResourceNotFoundException("Batch not found with ID: " + batchId));
    }

    private void requireBatchBelongsToFaculty(Batch batch, Faculty faculty) {
        if (batch.getDegree() == null || batch.getDegree().getFaculty() == null
                || !faculty.getId().equals(batch.getDegree().getFaculty().getId())) {
            throw new AccessDeniedException("The selected batch does not belong to the selected faculty.");
        }
    }

    private void requireFacultyMembership(User actor, Faculty faculty) {
        if (actor.getFaculty() == null || !actor.getFaculty().getId().equals(faculty.getId())) {
            throw new AccessDeniedException("You cannot appoint users outside your faculty.");
        }
    }

    private void createAndSend(String email, Role role, Faculty faculty, Batch batch) {
        String rawToken = UUID.randomUUID().toString();
        String normalizedEmail = email.trim().toLowerCase(Locale.ROOT);

        MagicLinkToken token = new MagicLinkToken();
        token.setTokenHash(SecurityUtils.hashToken(rawToken));
        token.setRawToken(rawToken);
        token.setEmail(normalizedEmail);
        token.setAssignedRole(role);
        token.setFaculty(faculty);
        token.setBatch(batch);
        token.setExpiresAt(Instant.now().plus(MAGIC_LINK_EXPIRY_HOURS, ChronoUnit.HOURS));
        token.setUsed(false);
        magicLinkTokenRepository.save(token);

        sendOnboardingEmail(normalizedEmail, rawToken, role);
    }

    private void sendOnboardingEmail(String toEmail, String token, Role role) {
        String registrationUrl = magicLinkProperties.getBaseUrl() + "/register?token=" + token;
        String roleName = role.name().replace("_", " ");
        String htmlBody = """
                <!DOCTYPE html>
                <html>
                <body style="font-family: Arial, sans-serif; color: #333; max-width: 600px; margin: 0 auto;">
                    <div style="background-color: #1a73e8; padding: 24px; border-radius: 8px 8px 0 0;">
                        <h1 style="color: white; margin: 0; font-size: 24px;">CampusCore</h1>
                    </div>
                    <div style="padding: 32px; background-color: #ffffff; border: 1px solid #e0e0e0; border-top: none; border-radius: 0 0 8px 8px;">
                        <h2>You've been appointed as %s</h2>
                        <p>You have been appointed as a <strong>%s</strong> on the CampusCore platform.</p>
                        <p>Click the button below to complete your registration. This link is valid for <strong>48 hours</strong> and can only be used once.</p>
                        <div style="text-align: center; margin: 32px 0;">
                            <a href="%s"
                               style="background-color: #1a73e8; color: white; padding: 14px 28px;
                                      text-decoration: none; border-radius: 6px; font-size: 16px;
                                      display: inline-block;">
                                Complete Registration
                            </a>
                        </div>
                        <p style="color: #666; font-size: 13px;">If the button doesn't work, copy and paste this link into your browser:</p>
                        <p style="word-break: break-all; color: #1a73e8; font-size: 13px;">%s</p>
                        <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 24px 0;">
                        <p style="color: #999; font-size: 12px;">If you did not expect this email, you can safely ignore it.</p>
                    </div>
                </body>
                </html>
                """.formatted(roleName, roleName, registrationUrl, registrationUrl);

        try {
            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, true, "UTF-8");
            helper.setFrom(fromAddress);
            helper.setTo(toEmail);
            helper.setSubject("CampusCore — Your Onboarding Invitation");
            helper.setText(htmlBody, true);
            mailSender.send(message);
        } catch (MessagingException e) {
            throw new IllegalStateException("Failed to send onboarding email to: " + toEmail, e);
        }
    }
}
