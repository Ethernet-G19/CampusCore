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
import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

@Service
public class MagicLinkService {

    private static final long MAGIC_LINK_EXPIRY_HOURS = 48L;

    @org.springframework.beans.factory.annotation.Value("${spring.mail.username:no-reply@campuscore.com}")
    private String fromAddress = "no-reply@campuscore.com";

    private final MagicLinkTokenRepository magicLinkTokenRepository;
    private final FacultyRepository facultyRepository;
    private final BatchRepository batchRepository;
    private final JavaMailSender mailSender;
    private final MagicLinkProperties magicLinkProperties;

    public MagicLinkService(MagicLinkTokenRepository magicLinkTokenRepository,
                            FacultyRepository facultyRepository,
                            BatchRepository batchRepository,
                            JavaMailSender mailSender,
                            MagicLinkProperties magicLinkProperties) {
        this.magicLinkTokenRepository = magicLinkTokenRepository;
        this.facultyRepository = facultyRepository;
        this.batchRepository = batchRepository;
        this.mailSender = mailSender;
        this.magicLinkProperties = magicLinkProperties;
    }

    @Transactional
    public void generateAndSendMagicLink(AppointRepRequest request) {
        Role role = request.getRole();
        if (role != Role.MAIN_REP && role != Role.SUB_REP) {
            throw new IllegalArgumentException("Only MAIN_REP or SUB_REP roles can be appointed via this endpoint.");
        }

        Faculty faculty = facultyRepository.findById(request.getFacultyId())
                .orElseThrow(() -> new IllegalArgumentException(
                        "Faculty not found with id: " + request.getFacultyId()));

        Batch batch = null;
        if (request.getBatchId() != null) {
            batch = batchRepository.findById(request.getBatchId())
                    .orElseThrow(() -> new IllegalArgumentException(
                            "Batch not found with id: " + request.getBatchId()));
        }

        // Validate SUB_REP must have a batch
        if (role == Role.SUB_REP && batch == null) {
            throw new IllegalArgumentException("SUB_REP role requires a batchId.");
        }

        String rawToken = UUID.randomUUID().toString();

        MagicLinkToken magicLinkToken = new MagicLinkToken();
        magicLinkToken.setToken(com.campuscore.backend.util.SecurityUtils.hashToken(rawToken));
        magicLinkToken.setRawToken(rawToken);
        magicLinkToken.setEmail(request.getEmail());
        magicLinkToken.setAssignedRole(role);
        magicLinkToken.setFaculty(faculty);
        magicLinkToken.setBatch(batch);
        magicLinkToken.setExpiresAt(Instant.now().plus(MAGIC_LINK_EXPIRY_HOURS, ChronoUnit.HOURS));
        magicLinkToken.setUsed(false);

        magicLinkTokenRepository.save(magicLinkToken);

        sendOnboardingEmail(request.getEmail(), rawToken, role);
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
            throw new RuntimeException("Failed to send onboarding email to: " + toEmail, e);
        }
    }
}
