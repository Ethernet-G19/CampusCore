package com.campuscore.backend.security;

import com.campuscore.backend.config.MagicLinkProperties;
import com.campuscore.backend.config.SecurityConfig;
import com.campuscore.backend.controller.AdminController;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.MagicLinkToken;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.exception.GlobalExceptionHandler;
import com.campuscore.backend.repository.BatchRepository;
import com.campuscore.backend.repository.FacultyRepository;
import com.campuscore.backend.repository.MagicLinkTokenRepository;
import com.campuscore.backend.repository.UserRepository;
import com.campuscore.backend.service.InvitationRateLimiter;
import com.campuscore.backend.service.MagicLinkService;
import com.campuscore.backend.service.RosterAndRepService;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.web.FilterChainProxy;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.junit.jupiter.web.SpringJUnitWebConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;

import java.security.SecureRandom;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Full Spring Security filter chain + @PreAuthorize + MagicLinkService integration test for bulk onboarding.
 */
@SpringJUnitWebConfig(BulkOnboardingSecurityTest.Config.class)
class BulkOnboardingSecurityTest {

    @TestConfiguration
    @EnableWebMvc
    @Import({SecurityConfig.class, JwtAuthenticationFilter.class, JwtService.class,
            UserDetailsServiceImpl.class, AdminController.class, MagicLinkService.class,
            GlobalExceptionHandler.class})
    static class Config {
        @Bean org.springframework.transaction.PlatformTransactionManager transactions() { return mock(org.springframework.transaction.PlatformTransactionManager.class); }
        @Bean UserRepository users() { return mock(UserRepository.class); }
        @Bean FacultyRepository faculties() { return mock(FacultyRepository.class); }
        @Bean BatchRepository batches() { return mock(BatchRepository.class); }
        @Bean MagicLinkTokenRepository tokens() { return mock(MagicLinkTokenRepository.class); }
        @Bean JavaMailSender mailSender() { return mock(JavaMailSender.class); }
        @Bean RosterAndRepService rosterAndRepService() { return mock(RosterAndRepService.class); }
        @Bean MagicLinkProperties magicLinkProperties() {
            MagicLinkProperties props = new MagicLinkProperties();
            props.setBaseUrl("https://campus.example");
            props.setAllowedEmailDomains(List.of("uom.lk"));
            props.setRateLimitMaxInvitations(2);
            props.setRateLimitWindowSeconds(60);
            return props;
        }
        @Bean InvitationRateLimiter rateLimiter(MagicLinkProperties props) {
            return new InvitationRateLimiter(props);
        }
    }

    @DynamicPropertySource
    static void jwtProperties(DynamicPropertyRegistry properties) {
        byte[] key = new byte[64];
        new SecureRandom().nextBytes(key);
        properties.add("application.security.jwt.secret-key", () -> Base64.getEncoder().encodeToString(key));
        properties.add("application.security.jwt.expiration", () -> 900000);
    }

    @Autowired WebApplicationContext context;
    @Autowired FilterChainProxy security;
    @Autowired JwtService jwt;
    @Autowired UserRepository users;
    @Autowired FacultyRepository faculties;
    @Autowired BatchRepository batches;
    @Autowired MagicLinkTokenRepository tokens;
    @Autowired JavaMailSender mailSender;

    private final ObjectMapper json = new ObjectMapper();
    private MockMvc mvc;
    private Faculty facultyA;
    private Faculty facultyB;
    private Batch batchA;
    private Batch batchB;
    private final Map<String, User> accounts = new HashMap<>();

    @BeforeEach
    void setUp() {
        reset(users, faculties, batches, tokens, mailSender);
        accounts.clear();
        facultyA = new Faculty(UUID.randomUUID(), "Engineering");
        facultyB = new Faculty(UUID.randomUUID(), "Science");
        Degree degreeA = new Degree(UUID.randomUUID(), "CSE", facultyA);
        Degree degreeB = new Degree(UUID.randomUUID(), "Math", facultyB);
        batchA = new Batch(UUID.randomUUID(), "Batch 24", "2024", degreeA);
        batchB = new Batch(UUID.randomUUID(), "Batch 24 Sci", "2024", degreeB);

        when(users.findByEmailIgnoreCase(anyString()))
                .thenAnswer(call -> Optional.ofNullable(accounts.get(call.getArgument(0))));
        when(users.findWithOrganizationByEmailIgnoreCase(anyString()))
                .thenAnswer(call -> Optional.ofNullable(accounts.get(call.getArgument(0))));
        when(faculties.findById(facultyA.getId())).thenReturn(Optional.of(facultyA));
        when(faculties.findById(facultyB.getId())).thenReturn(Optional.of(facultyB));
        when(batches.findWithOrganizationById(batchA.getId())).thenReturn(Optional.of(batchA));
        when(batches.findWithOrganizationById(batchB.getId())).thenReturn(Optional.of(batchB));
        when(tokens.save(any(MagicLinkToken.class))).thenAnswer(call -> call.getArgument(0));
        when(mailSender.createMimeMessage()).thenAnswer(ignored -> new MimeMessage((Session) null));

        mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(security).build();
    }

    @Test
    void unauthenticatedSubRepAndStudentAreRejectedWith401Or403() throws Exception {
        Map<String, Object> payload = Map.of(
                "facultyId", facultyA.getId(),
                "batchId", batchA.getId(),
                "emails", List.of("newstudent@uom.lk")
        );

        mvc.perform(post("/api/v1/admin/invite-students/bulk")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(payload)))
                .andExpect(status().isUnauthorized());

        User student = account(Role.STUDENT, facultyA, batchA);
        mvc.perform(post("/api/v1/admin/invite-students/bulk")
                        .header("Authorization", "Bearer " + jwt.generateToken(student))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(payload)))
                .andExpect(status().isForbidden());

        User subRep = account(Role.SUB_REP, facultyA, batchA);
        mvc.perform(post("/api/v1/admin/invite-students/bulk")
                        .header("Authorization", "Bearer " + jwt.generateToken(subRep))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(payload)))
                .andExpect(status().isForbidden());
    }

    @Test
    void mainRepCanBulkInviteWithinOwnBatchAndGets429WhenRateLimitExhausted() throws Exception {
        User mainRep = account(Role.MAIN_REP, facultyA, batchA);
        String bearer = "Bearer " + jwt.generateToken(mainRep);

        // Cross-batch attempt is denied
        mvc.perform(post("/api/v1/admin/invite-students/bulk")
                        .header("Authorization", bearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of(
                                "facultyId", facultyB.getId(),
                                "batchId", batchB.getId(),
                                "emails", List.of("s1@uom.lk")
                        ))))
                .andExpect(status().isForbidden());

        // Valid batch with 2 valid + 1 invalid email consumes the 2-slot quota
        mvc.perform(post("/api/v1/admin/invite-students/bulk")
                        .header("Authorization", bearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of(
                                "facultyId", facultyA.getId(),
                                "batchId", batchA.getId(),
                                "emails", List.of("s1@uom.lk", "bad@gmail.com", "s2@uom.lk")
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sentCount").value(2))
                .andExpect(jsonPath("$.failedCount").value(1));

        // Next request exceeds rate limit -> 429 Too Many Requests
        mvc.perform(post("/api/v1/admin/invite-students/bulk")
                        .header("Authorization", bearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of(
                                "facultyId", facultyA.getId(),
                                "batchId", batchA.getId(),
                                "emails", List.of("s3@uom.lk")
                        ))))
                .andExpect(status().isTooManyRequests());
    }

    private User account(Role role, Faculty faculty, Batch batch) {
        User user = new User();
        user.setId(UUID.randomUUID());
        user.setEmail(user.getId() + "@uom.lk");
        user.setFirstName("Test");
        user.setLastName(role.name());
        user.setRole(role);
        user.setFaculty(faculty);
        user.setBatch(batch);
        user.setActivated(true);
        accounts.put(user.getEmail(), user);
        return user;
    }
}
