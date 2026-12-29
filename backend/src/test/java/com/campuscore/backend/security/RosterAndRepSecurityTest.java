package com.campuscore.backend.security;

import com.campuscore.backend.config.SecurityConfig;
import com.campuscore.backend.controller.AdminController;
import com.campuscore.backend.controller.CurrentSessionController;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.MagicLinkToken;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.exception.GlobalExceptionHandler;
import com.campuscore.backend.repository.BatchRepository;
import com.campuscore.backend.repository.DegreeRepository;
import com.campuscore.backend.repository.FacultyRepository;
import com.campuscore.backend.repository.MagicLinkTokenRepository;
import com.campuscore.backend.repository.UserRepository;
import com.campuscore.backend.service.CurrentSessionService;
import com.campuscore.backend.service.MagicLinkService;
import com.campuscore.backend.service.RosterAndRepService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.security.web.FilterChainProxy;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.junit.jupiter.web.SpringJUnitWebConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;

import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Full Spring Security integration test verifying roster scoping, SUB_REP promotion/demotion,
 * privilege escalation rejection, and live /api/v1/session updates with real JWT filters.
 */
@SpringJUnitWebConfig(RosterAndRepSecurityTest.Config.class)
class RosterAndRepSecurityTest {

    @TestConfiguration
    @EnableWebMvc
    @Import({SecurityConfig.class, JwtAuthenticationFilter.class, JwtService.class,
            UserDetailsServiceImpl.class, AdminController.class, CurrentSessionController.class,
            CurrentSessionService.class, RosterAndRepService.class, GlobalExceptionHandler.class})
    static class Config {
        @Bean org.springframework.transaction.PlatformTransactionManager transactions() { return mock(org.springframework.transaction.PlatformTransactionManager.class); }
        @Bean UserRepository users() { return mock(UserRepository.class); }
        @Bean MagicLinkTokenRepository tokens() { return mock(MagicLinkTokenRepository.class); }
        @Bean FacultyRepository faculties() { return mock(FacultyRepository.class); }
        @Bean DegreeRepository degrees() { return mock(DegreeRepository.class); }
        @Bean BatchRepository batches() { return mock(BatchRepository.class); }
        @Bean MagicLinkService magicLinkService() { return mock(MagicLinkService.class); }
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
    @Autowired MagicLinkTokenRepository tokens;
    @Autowired FacultyRepository faculties;
    @Autowired DegreeRepository degrees;
    @Autowired BatchRepository batches;

    private MockMvc mvc;
    private Faculty facultyA;
    private Faculty facultyB;
    private Degree degreeA;
    private Degree degreeB;
    private Batch batchA1;
    private Batch batchA2;
    private Batch batchB1;
    private final Map<String, User> accountsByEmail = new HashMap<>();
    private final Map<UUID, User> accountsById = new HashMap<>();

    @BeforeEach
    void setUp() {
        reset(users, tokens, faculties, degrees, batches);
        accountsByEmail.clear();
        accountsById.clear();

        facultyA = new Faculty(UUID.randomUUID(), "Engineering");
        facultyB = new Faculty(UUID.randomUUID(), "Science");
        degreeA = new Degree(UUID.randomUUID(), "CSE", facultyA);
        degreeB = new Degree(UUID.randomUUID(), "Math", facultyB);
        batchA1 = new Batch(UUID.randomUUID(), "Batch 24", "2024", degreeA);
        batchA2 = new Batch(UUID.randomUUID(), "Batch 25", "2025", degreeA);
        batchB1 = new Batch(UUID.randomUUID(), "Sci 24", "2024", degreeB);

        when(users.findByEmailIgnoreCase(anyString()))
                .thenAnswer(call -> Optional.ofNullable(accountsByEmail.get(call.getArgument(0))));
        when(users.findWithOrganizationByEmailIgnoreCase(anyString()))
                .thenAnswer(call -> Optional.ofNullable(accountsByEmail.get(call.getArgument(0))));
        when(users.findWithOrganizationById(any(UUID.class)))
                .thenAnswer(call -> Optional.ofNullable(accountsById.get(call.getArgument(0))));
        when(users.save(any(User.class))).thenAnswer(call -> call.getArgument(0));

        when(faculties.findById(facultyA.getId())).thenReturn(Optional.of(facultyA));
        when(faculties.findById(facultyB.getId())).thenReturn(Optional.of(facultyB));
        when(degrees.findById(degreeA.getId())).thenReturn(Optional.of(degreeA));
        when(degrees.findById(degreeB.getId())).thenReturn(Optional.of(degreeB));
        when(batches.findWithOrganizationById(batchA1.getId())).thenReturn(Optional.of(batchA1));
        when(batches.findWithOrganizationById(batchA2.getId())).thenReturn(Optional.of(batchA2));
        when(batches.findWithOrganizationById(batchB1.getId())).thenReturn(Optional.of(batchB1));

        mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(security).build();
    }

    @Test
    void subRepAndStudentCannotAccessRosterOrPromotionEndpoints() throws Exception {
        User student = account(Role.STUDENT, facultyA, batchA1);
        User subRep = account(Role.SUB_REP, facultyA, batchA1);

        mvc.perform(get("/api/v1/admin/roster")).andExpect(status().isUnauthorized());

        for (User actor : List.of(student, subRep)) {
            String bearer = "Bearer " + jwt.generateToken(actor);
            mvc.perform(get("/api/v1/admin/roster").header("Authorization", bearer))
                    .andExpect(status().isForbidden());
            mvc.perform(post("/api/v1/admin/users/{id}/promote-sub-rep", student.getId())
                            .header("Authorization", bearer))
                    .andExpect(status().isForbidden());
            mvc.perform(post("/api/v1/admin/users/{id}/demote-sub-rep", subRep.getId())
                            .header("Authorization", bearer))
                    .andExpect(status().isForbidden());
        }
    }

    @Test
    void mainRepPromotionAndDemotionUpdatesLiveSessionAndBlocksCrossBatchAccess() throws Exception {
        User mainRep = account(Role.MAIN_REP, facultyA, batchA1);
        User studentInBatch = account(Role.STUDENT, facultyA, batchA1);
        User studentOtherBatch = account(Role.STUDENT, facultyA, batchA2);
        User otherFacultyAdmin = account(Role.FACULTY_ADMIN, facultyB, batchB1);

        when(users.findWithOrganizationByBatch_IdAndRoleInOrderByCreatedAtDesc(eq(batchA1.getId()), any()))
                .thenReturn(List.of(mainRep, studentInBatch));
        MagicLinkToken pending = new MagicLinkToken();
        pending.setEmail("pending@uom.lk");
        pending.setAssignedRole(Role.STUDENT);
        pending.setFaculty(facultyA);
        pending.setBatch(batchA1);
        pending.setExpiresAt(Instant.now().plusSeconds(3600));
        when(tokens.findByBatch_IdAndIsUsedFalseAndExpiresAtAfterOrderByCreatedAtDesc(eq(batchA1.getId()), any()))
                .thenReturn(List.of(pending));

        String mainRepBearer = "Bearer " + jwt.generateToken(mainRep);
        String studentJwt = jwt.generateToken(studentInBatch);

        // Roster returns active & pending members scoped to batchA1
        mvc.perform(get("/api/v1/admin/roster").header("Authorization", mainRepBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(3))
                .andExpect(jsonPath("$.totalElements").value(3));

        // Cross-batch roster query is denied
        mvc.perform(get("/api/v1/admin/roster")
                        .param("batchId", batchA2.getId().toString())
                        .header("Authorization", mainRepBearer))
                .andExpect(status().isForbidden());

        // Cross-batch promotion is denied
        mvc.perform(post("/api/v1/admin/users/{id}/promote-sub-rep", studentOtherBatch.getId())
                        .header("Authorization", mainRepBearer))
                .andExpect(status().isForbidden());

        // Escalation against Faculty Admin is denied
        mvc.perform(post("/api/v1/admin/users/{id}/demote-sub-rep", otherFacultyAdmin.getId())
                        .header("Authorization", mainRepBearer))
                .andExpect(status().isForbidden());

        // Promote student -> SUB_REP and verify /api/v1/session immediately reflects SUB_REP using existing JWT
        mvc.perform(post("/api/v1/admin/users/{id}/promote-sub-rep", studentInBatch.getId())
                        .header("Authorization", mainRepBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("SUB_REP"));

        mvc.perform(get("/api/v1/session").header("Authorization", "Bearer " + studentJwt))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("SUB_REP"));

        // Demote SUB_REP -> STUDENT and verify /api/v1/session immediately reflects STUDENT
        mvc.perform(post("/api/v1/admin/users/{id}/demote-sub-rep", studentInBatch.getId())
                        .header("Authorization", mainRepBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("STUDENT"));

        mvc.perform(get("/api/v1/session").header("Authorization", "Bearer " + studentJwt))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("STUDENT"));
    }

    private User account(Role role, Faculty faculty, Batch batch) {
        User u = new User();
        u.setId(UUID.randomUUID());
        u.setEmail(u.getId() + "@uom.lk");
        u.setFirstName("User");
        u.setLastName(role.name());
        u.setRole(role);
        u.setFaculty(faculty);
        u.setDegree(batch != null ? batch.getDegree() : null);
        u.setBatch(batch);
        u.setActivated(true);
        accountsByEmail.put(u.getEmail(), u);
        accountsById.put(u.getId(), u);
        return u;
    }
}
