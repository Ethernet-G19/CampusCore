package com.campuscore.backend.service;

import com.campuscore.backend.config.MagicLinkProperties;
import com.campuscore.backend.dto.AppointRepRequest;
import com.campuscore.backend.dto.BulkInviteItemStatus;
import com.campuscore.backend.dto.BulkInviteResultItemDto;
import com.campuscore.backend.dto.BulkInviteStudentsRequest;
import com.campuscore.backend.dto.BulkInviteStudentsResponse;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.MagicLinkToken;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.exception.InvalidOperationException;
import com.campuscore.backend.exception.DuplicateResourceException;
import com.campuscore.backend.exception.RateLimitExceededException;
import com.campuscore.backend.exception.ResourceNotFoundException;
import com.campuscore.backend.repository.BatchRepository;
import com.campuscore.backend.repository.FacultyRepository;
import com.campuscore.backend.repository.MagicLinkTokenRepository;
import com.campuscore.backend.repository.UserRepository;
import com.campuscore.backend.util.SecurityUtils;
import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.mail.MailException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

@Service
public class MagicLinkService {
    private static final Logger log = LoggerFactory.getLogger(MagicLinkService.class);

    private static final long MAGIC_LINK_EXPIRY_HOURS = 48L;
    private static final int MAX_EMAIL_LENGTH = 255;
    private static final Pattern UNIVERSITY_EMAIL_PATTERN = Pattern.compile(
            "^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(\\.[a-z0-9-]+)+$"
    );

    @Value("${spring.mail.username:no-reply@campuscore.com}")
    private String fromAddress = "no-reply@campuscore.com";

    private final MagicLinkTokenRepository magicLinkTokenRepository;
    private final FacultyRepository facultyRepository;
    private final BatchRepository batchRepository;
    private final UserRepository userRepository;
    private final JavaMailSender mailSender;
    private final MagicLinkProperties magicLinkProperties;
    private final InvitationRateLimiter rateLimiter;
    private org.springframework.transaction.support.TransactionTemplate invitationTransaction;

    @Autowired
    void configureTransactions(org.springframework.transaction.PlatformTransactionManager manager) {
        invitationTransaction = new org.springframework.transaction.support.TransactionTemplate(manager);
        invitationTransaction.setPropagationBehavior(org.springframework.transaction.TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    private MagicLinkToken deliverBulkInvitation(String email, Faculty faculty, Batch batch) {
        java.util.function.Supplier<MagicLinkToken> delivery = () -> {
            magicLinkTokenRepository.lockInvitationEmail(email);
            if (userRepository.existsByEmailIgnoreCase(email)) {
                throw new DuplicateResourceException("Invitation eligibility changed.");
            }
            MagicLinkToken token = createToken(email, Role.STUDENT, faculty, batch);
            sendOnboardingEmail(email, token.getRawToken(), Role.STUDENT);
            return token;
        };
        return invitationTransaction == null ? delivery.get() : invitationTransaction.execute(status -> delivery.get());
    }

    public MagicLinkService(MagicLinkTokenRepository magicLinkTokenRepository,
                            FacultyRepository facultyRepository,
                            BatchRepository batchRepository,
                            UserRepository userRepository,
                            JavaMailSender mailSender,
                            MagicLinkProperties magicLinkProperties) {
        this(magicLinkTokenRepository, facultyRepository, batchRepository, userRepository,
                mailSender, magicLinkProperties, new InvitationRateLimiter(magicLinkProperties));
    }

    @Autowired
    public MagicLinkService(MagicLinkTokenRepository magicLinkTokenRepository,
                            FacultyRepository facultyRepository,
                            BatchRepository batchRepository,
                            UserRepository userRepository,
                            JavaMailSender mailSender,
                            MagicLinkProperties magicLinkProperties,
                            InvitationRateLimiter rateLimiter) {
        this.magicLinkTokenRepository = magicLinkTokenRepository;
        this.facultyRepository = facultyRepository;
        this.batchRepository = batchRepository;
        this.userRepository = userRepository;
        this.mailSender = mailSender;
        this.magicLinkProperties = magicLinkProperties;
        this.rateLimiter = rateLimiter != null ? rateLimiter : new InvitationRateLimiter(magicLinkProperties);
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

    @Transactional(noRollbackFor = ResourceNotFoundException.class)
    public void resendPendingInvitation(String email, String actorEmail) {
        User actor = loadActor(actorEmail);
        requireInvitationManager(actor);
        String normalizedEmail = email.trim().toLowerCase(Locale.ROOT);
        magicLinkTokenRepository.lockInvitationEmail(normalizedEmail);
        Instant now = Instant.now();
        magicLinkTokenRepository.markExpiredInvitationsUsed(normalizedEmail, now);
        MagicLinkToken existing = findPendingInvitation(normalizedEmail, now);
        requireInvitationScope(actor, existing);
        if (existing.isUsed() || !existing.getExpiresAt().isAfter(Instant.now())) {
            throw new ResourceNotFoundException("No active pending invitation was found.");
        }
        if (userRepository.findByEmailIgnoreCase(normalizedEmail)
                .filter(user -> user.isActivated() && !(existing.getAssignedRole() == Role.SUB_REP
                        && user.getRole() == Role.STUDENT && user.getBatch() != null
                        && existing.getBatch() != null
                        && user.getBatch().getId().equals(existing.getBatch().getId())
                        && user.getFaculty() != null && existing.getFaculty() != null
                        && user.getFaculty().getId().equals(existing.getFaculty().getId()))).isPresent()) {
            // The locked invitation may have been redeemed before this resend acquired it.
            // Never mint a second redeemable link for an activated account.
            existing.setUsed(true);
            magicLinkTokenRepository.save(existing);
            throw new ResourceNotFoundException("No active pending invitation was found.");
        }

        existing.setUsed(true);
        magicLinkTokenRepository.save(existing);
        MagicLinkToken replacement = createToken(
                normalizedEmail, existing.getAssignedRole(), existing.getFaculty(), existing.getBatch());
        sendOnboardingEmail(normalizedEmail, replacement.getRawToken(), replacement.getAssignedRole());
    }

    @Transactional
    public void cancelPendingInvitation(String email, String actorEmail) {
        User actor = loadActor(actorEmail);
        requireInvitationManager(actor);
        String normalizedEmail = email.trim().toLowerCase(Locale.ROOT);
        magicLinkTokenRepository.lockInvitationEmail(normalizedEmail);
        Instant now = Instant.now();
        MagicLinkToken invitation = findPendingInvitation(normalizedEmail, now);
        requireInvitationScope(actor, invitation);
        if (invitation.isUsed() || !invitation.getExpiresAt().isAfter(Instant.now())) {
            throw new ResourceNotFoundException("No active pending invitation was found.");
        }

        invitation.setUsed(true);
        magicLinkTokenRepository.save(invitation);
    }

    public BulkInviteStudentsResponse bulkInviteStudents(BulkInviteStudentsRequest request, String actorEmail) {
        User actor = loadActor(actorEmail);
        requireBulkStudentInviter(actor);

        Faculty faculty = findFaculty(request.getFacultyId());
        Batch batch = findBatchWithOrganization(request.getBatchId());
        requireBatchBelongsToFaculty(batch, faculty);
        validateBulkActorScope(actor, faculty, batch);

        List<String> rawEmails = request.getEmails();
        int maxBatchSize = resolveMaxBulkBatchSize();
        if (rawEmails == null || rawEmails.isEmpty()) {
            throw new InvalidOperationException("At least one student email is required.");
        }
        if (rawEmails.size() > maxBatchSize) {
            throw new InvalidOperationException("Bulk invitations cannot exceed " + maxBatchSize + " emails per request.");
        }

        if (rateLimiter.remainingQuota(actor.getEmail()) <= 0) {
            throw new RateLimitExceededException("Invitation rate limit exceeded. Please wait before sending more invitations.");
        }

        List<BulkInviteResultItemDto> results = new ArrayList<>(rawEmails.size());
        Set<String> seenInRequest = new HashSet<>();
        int sentCount = 0;
        int skippedCount = 0;
        int failedCount = 0;
        Instant now = Instant.now();

        for (int index = 0; index < rawEmails.size(); index++) {
            int rowNumber = index + 1;
            String rawEmail = rawEmails.get(index);
            String normalizedEmail = rawEmail != null ? rawEmail.trim().toLowerCase(Locale.ROOT) : "";

            if (!isValidUniversityEmail(normalizedEmail)) {
                failedCount++;
                results.add(new BulkInviteResultItemDto(
                        rowNumber,
                        normalizedEmail,
                        BulkInviteItemStatus.FAILED_INVALID_EMAIL,
                        "Invalid or non-university email address."
                ));
                continue;
            }

            if (!seenInRequest.add(normalizedEmail)) {
                skippedCount++;
                results.add(new BulkInviteResultItemDto(
                        rowNumber,
                        normalizedEmail,
                        BulkInviteItemStatus.SKIPPED_DUPLICATE_IN_REQUEST,
                        "Duplicate email in the same bulk request."
                ));
                continue;
            }

            boolean globallyRegistered = userRepository.existsByEmailIgnoreCase(normalizedEmail);
            if (globallyRegistered) {
                if (accountIsInBulkScope(actor, faculty, batch, normalizedEmail)) {
                    skippedCount++;
                    results.add(new BulkInviteResultItemDto(
                            rowNumber,
                            normalizedEmail,
                            BulkInviteItemStatus.SKIPPED_ALREADY_REGISTERED,
                            "An account is already registered for this email."
                    ));
                } else {
                    failedCount++;
                    results.add(new BulkInviteResultItemDto(
                            rowNumber,
                            normalizedEmail,
                            BulkInviteItemStatus.FAILED_DELIVERY,
                            "The invitation could not be processed."
                    ));
                }
                continue;
            }

            boolean globallyPending = magicLinkTokenRepository
                    .existsByEmailIgnoreCaseAndIsUsedFalseAndExpiresAtAfter(normalizedEmail, now);
            if (globallyPending) {
                if (pendingInvitationIsInBulkScope(actor, faculty, batch, normalizedEmail, now)) {
                    skippedCount++;
                    results.add(new BulkInviteResultItemDto(
                            rowNumber,
                            normalizedEmail,
                            BulkInviteItemStatus.SKIPPED_PENDING_INVITATION,
                            "An active pending invitation already exists for this email."
                    ));
                } else {
                    failedCount++;
                    results.add(new BulkInviteResultItemDto(
                            rowNumber,
                            normalizedEmail,
                            BulkInviteItemStatus.FAILED_DELIVERY,
                            "The invitation could not be processed."
                    ));
                }
                continue;
            }

            if (!rateLimiter.tryConsume(actor.getEmail())) {
                failedCount++;
                results.add(new BulkInviteResultItemDto(
                        rowNumber,
                        normalizedEmail,
                        BulkInviteItemStatus.FAILED_RATE_LIMITED,
                        "Rate limit reached during bulk dispatch; retry remaining emails later."
                ));
                continue;
            }

            MagicLinkToken persistedToken = null;
            try {
                persistedToken = deliverBulkInvitation(normalizedEmail, faculty, batch);
                sentCount++;
                results.add(new BulkInviteResultItemDto(
                        rowNumber,
                        normalizedEmail,
                        BulkInviteItemStatus.SENT,
                        "Onboarding invitation sent."
                ));
            } catch (DuplicateResourceException | DataIntegrityViolationException ex) {
                log.warn("Bulk invitation concurrency conflict at row {}", rowNumber);
                Instant conflictNow = Instant.now();
                if (pendingInvitationIsInBulkScope(actor, faculty, batch, normalizedEmail, conflictNow)) {
                    skippedCount++;
                    results.add(new BulkInviteResultItemDto(
                            rowNumber,
                            normalizedEmail,
                            BulkInviteItemStatus.SKIPPED_PENDING_INVITATION,
                            "An active pending invitation already exists for this email."
                    ));
                } else if (magicLinkTokenRepository.existsByEmailIgnoreCaseAndIsUsedFalseAndExpiresAtAfter(
                        normalizedEmail, conflictNow)
                        || userRepository.existsByEmailIgnoreCase(normalizedEmail)) {
                    failedCount++;
                    results.add(new BulkInviteResultItemDto(
                            rowNumber,
                            normalizedEmail,
                            BulkInviteItemStatus.FAILED_DELIVERY,
                            "The invitation could not be processed."
                    ));
                } else {
                    throw ex;
                }
            } catch (MailException | IllegalStateException ex) {
                log.warn("Bulk invitation delivery failed at row {}", rowNumber);
                if (persistedToken != null) {
                    magicLinkTokenRepository.delete(persistedToken);
                }
                failedCount++;
                results.add(new BulkInviteResultItemDto(
                        rowNumber,
                        normalizedEmail,
                        BulkInviteItemStatus.FAILED_DELIVERY,
                        "Failed to deliver onboarding email."
                ));
            }
        }

        return new BulkInviteStudentsResponse(
                faculty.getId(),
                batch.getId(),
                rawEmails.size(),
                sentCount,
                skippedCount,
                failedCount,
                List.copyOf(results)
        );
    }

    private void requireBulkStudentInviter(User actor) {
        Role role = actor.getRole();
        if (role != Role.SYSTEM_ADMIN && role != Role.FACULTY_ADMIN && role != Role.MAIN_REP) {
            throw new AccessDeniedException("Your role cannot bulk-invite students.");
        }
    }

    private boolean accountIsInBulkScope(User actor, Faculty faculty, Batch batch, String email) {
        if (actor.getRole() == Role.SYSTEM_ADMIN) {
            return userRepository.existsByEmailIgnoreCase(email);
        }
        if (actor.getRole() == Role.MAIN_REP) {
            return userRepository.existsByEmailIgnoreCaseAndFaculty_IdAndBatch_Id(
                    email, faculty.getId(), batch.getId());
        }
        return userRepository.existsByEmailIgnoreCaseAndFaculty_Id(email, faculty.getId());
    }

    private boolean pendingInvitationIsInBulkScope(User actor, Faculty faculty, Batch batch,
                                                   String email, Instant now) {
        if (actor.getRole() == Role.SYSTEM_ADMIN) {
            return magicLinkTokenRepository
                    .existsByEmailIgnoreCaseAndIsUsedFalseAndExpiresAtAfter(email, now);
        }
        if (actor.getRole() == Role.MAIN_REP) {
            return magicLinkTokenRepository
                    .existsByEmailIgnoreCaseAndBatch_IdAndIsUsedFalseAndExpiresAtAfter(
                            email, batch.getId(), now);
        }
        return magicLinkTokenRepository
                .existsByEmailIgnoreCaseAndFaculty_IdAndIsUsedFalseAndExpiresAtAfter(
                        email, faculty.getId(), now);
    }

    private void requireInvitationManager(User actor) {
        Role role = actor.getRole();
        if (role != Role.SYSTEM_ADMIN && role != Role.FACULTY_ADMIN && role != Role.MAIN_REP) {
            throw new AccessDeniedException("Your role cannot manage pending invitations.");
        }
    }

    private MagicLinkToken findPendingInvitation(String email, Instant now) {
        return magicLinkTokenRepository
                .findFirstByEmailIgnoreCaseAndIsUsedFalseAndExpiresAtAfterOrderByCreatedAtDesc(email, now)
                .orElseThrow(() -> new ResourceNotFoundException("No active pending invitation was found."));
    }

    private void requireInvitationScope(User actor, MagicLinkToken invitation) {
        if (!canManageInvitationRole(actor.getRole(), invitation.getAssignedRole())) {
            throw new AccessDeniedException("Your role cannot manage invitations for the invited role.");
        }
        if (actor.getRole() == Role.SYSTEM_ADMIN) {
            return;
        }
        Faculty invitationFaculty = invitation.getFaculty();
        if (invitationFaculty == null && invitation.getBatch() != null
                && invitation.getBatch().getDegree() != null) {
            invitationFaculty = invitation.getBatch().getDegree().getFaculty();
        }
        if (actor.getFaculty() == null || invitationFaculty == null
                || !actor.getFaculty().getId().equals(invitationFaculty.getId())) {
            throw new AccessDeniedException("You cannot manage invitations outside your faculty.");
        }
        if (actor.getRole() == Role.MAIN_REP
                && (actor.getBatch() == null || invitation.getBatch() == null
                || !actor.getBatch().getId().equals(invitation.getBatch().getId()))) {
            throw new AccessDeniedException("Main Reps can manage invitations only in their assigned batch.");
        }
    }

    private boolean canManageInvitationRole(Role actorRole, Role invitedRole) {
        return switch (actorRole) {
            case SYSTEM_ADMIN -> invitedRole == Role.FACULTY_ADMIN || invitedRole == Role.STUDENT;
            case FACULTY_ADMIN -> invitedRole == Role.MAIN_REP || invitedRole == Role.STUDENT;
            case MAIN_REP -> invitedRole == Role.SUB_REP || invitedRole == Role.STUDENT;
            default -> false;
        };
    }

    private void validateBulkActorScope(User actor, Faculty faculty, Batch batch) {
        if (actor.getRole() == Role.SYSTEM_ADMIN) {
            return;
        }
        requireFacultyMembership(actor, faculty);
        if (actor.getRole() == Role.MAIN_REP
                && (actor.getBatch() == null || !actor.getBatch().getId().equals(batch.getId()))) {
            throw new AccessDeniedException("Main Reps can bulk-invite students only in their assigned batch.");
        }
    }

    private boolean isValidUniversityEmail(String normalizedEmail) {
        if (normalizedEmail == null || normalizedEmail.isEmpty() || normalizedEmail.length() > MAX_EMAIL_LENGTH) {
            return false;
        }
        if (!UNIVERSITY_EMAIL_PATTERN.matcher(normalizedEmail).matches()) {
            return false;
        }
        int atIndex = normalizedEmail.lastIndexOf('@');
        String domain = normalizedEmail.substring(atIndex + 1);
        List<String> configured = magicLinkProperties != null ? magicLinkProperties.getAllowedEmailDomains() : null;
        List<String> allowedDomains = (configured == null || configured.isEmpty())
                ? MagicLinkProperties.DEFAULT_ALLOWED_EMAIL_DOMAINS
                : configured;
        for (String allowed : allowedDomains) {
            if (allowed == null || allowed.isBlank()) {
                continue;
            }
            String normalizedAllowed = allowed.trim().toLowerCase(Locale.ROOT);
            if (domain.equals(normalizedAllowed) || domain.endsWith("." + normalizedAllowed)) {
                return true;
            }
        }
        return false;
    }

    private int resolveMaxBulkBatchSize() {
        int configured = magicLinkProperties != null ? magicLinkProperties.getMaxBulkBatchSize() : 50;
        return configured > 0 ? configured : 50;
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

    private Batch findBatchWithOrganization(UUID batchId) {
        if (batchId == null) {
            throw new AccessDeniedException("A valid batch is required for this invitation.");
        }
        return batchRepository.findWithOrganizationById(batchId)
                .or(() -> batchRepository.findById(batchId))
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
        MagicLinkToken token = createToken(email, role, faculty, batch);
        sendOnboardingEmail(token.getEmail(), token.getRawToken(), role);
    }

    private MagicLinkToken createToken(String email, Role role, Faculty faculty, Batch batch) {
        String rawToken = UUID.randomUUID().toString();
        String normalizedEmail = email.trim().toLowerCase(Locale.ROOT);
        magicLinkTokenRepository.lockInvitationEmail(normalizedEmail);
        Instant now = Instant.now();
        userRepository.findByEmailIgnoreCase(normalizedEmail).ifPresent(user -> {
            boolean promotion = role == Role.SUB_REP && user.getRole() == Role.STUDENT
                    && user.getBatch() != null && batch != null && user.getBatch().getId().equals(batch.getId())
                    && user.getFaculty() != null && faculty != null && user.getFaculty().getId().equals(faculty.getId());
            if (user.isActivated() && !promotion) {
                throw new DuplicateResourceException("Invitation eligibility changed.");
            }
        });
        magicLinkTokenRepository.markExpiredInvitationsUsed(normalizedEmail, now);
        if (magicLinkTokenRepository.existsByEmailIgnoreCaseAndIsUsedFalseAndExpiresAtAfter(normalizedEmail, now)) {
            throw new DuplicateResourceException("An active pending invitation already exists for this email.");
        }

        MagicLinkToken token = new MagicLinkToken();
        token.setTokenHash(SecurityUtils.hashToken(rawToken));
        token.setRawToken(rawToken);
        token.setEmail(normalizedEmail);
        token.setAssignedRole(role);
        token.setFaculty(faculty);
        token.setBatch(batch);
        token.setExpiresAt(Instant.now().plus(MAGIC_LINK_EXPIRY_HOURS, ChronoUnit.HOURS));
        token.setUsed(false);
        MagicLinkToken saved = magicLinkTokenRepository.save(token);
        if (saved != null) {
            if (saved.getRawToken() == null) {
                saved.setRawToken(rawToken);
            }
            return saved;
        }
        return token;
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
            throw new IllegalStateException("Failed to send onboarding email.");
        }
    }
}
