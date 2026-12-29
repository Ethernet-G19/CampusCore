package com.campuscore.backend.security;

import com.campuscore.backend.config.SecurityConfig;
import com.campuscore.backend.controller.CurrentSessionController;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.exception.GlobalExceptionHandler;
import com.campuscore.backend.repository.UserRepository;
import com.campuscore.backend.service.CurrentSessionService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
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
import java.util.Base64;
import java.util.Optional;
import java.util.UUID;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Uses the real JWT filter and session service. No database writes. */
@SpringJUnitWebConfig(CurrentSessionSecurityTest.Config.class)
class CurrentSessionSecurityTest {
    @TestConfiguration @EnableWebMvc
    @Import({SecurityConfig.class, JwtAuthenticationFilter.class, JwtService.class, UserDetailsServiceImpl.class,
            CurrentSessionController.class, CurrentSessionService.class, GlobalExceptionHandler.class})
    static class Config {
        @Bean UserRepository users() { return mock(UserRepository.class); }
    }

    @DynamicPropertySource
    static void jwtProperties(DynamicPropertyRegistry properties) {
        byte[] key = new byte[64]; new SecureRandom().nextBytes(key);
        String secret = Base64.getEncoder().encodeToString(key);
        properties.add("application.security.jwt.secret-key", () -> secret);
        properties.add("application.security.jwt.expiration", () -> 900000);
    }

    @Autowired WebApplicationContext context;
    @Autowired FilterChainProxy security;
    @Autowired JwtService jwt;
    @Autowired UserRepository users;
    MockMvc mvc;
    User user;
    Faculty faculty;

    @BeforeEach void setup() {
        reset(users);
        faculty = new Faculty(UUID.randomUUID(), "Assigned faculty");
        user = new User(); user.setEmail(UUID.randomUUID() + "@session.test");
        user.setFirstName("Current"); user.setLastName("User"); user.setRole(Role.STUDENT);
        user.setFaculty(faculty); user.setActivated(true);
        when(users.findByEmailIgnoreCase(user.getEmail())).thenAnswer(call -> Optional.of(user));
        when(users.findWithOrganizationByEmailIgnoreCase(user.getEmail())).thenAnswer(call -> Optional.of(user));
        mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(security).build();
    }

    @ParameterizedTest @EnumSource(Role.class)
    void allFiveRolesReceiveOnlyPublicContext(Role role) throws Exception {
        user.setRole(role);
        mvc.perform(get("/api/v1/session").header("Authorization", "Bearer " + jwt.generateToken(user)))
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(content().json("{\"displayName\":\"Current User\",\"role\":\"" + role.name()
                        + "\",\"facultyId\":\"" + faculty.getId() + "\",\"facultyName\":\"Assigned faculty\",\"batchId\":null,\"batchName\":null}", true));
    }

    @Test void noFacultyIsRepresentedAsNull() throws Exception {
        user.setFaculty(null);
        mvc.perform(get("/api/v1/session").header("Authorization", "Bearer " + jwt.generateToken(user)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.facultyId").isEmpty())
                .andExpect(jsonPath("$.facultyName").isEmpty()).andExpect(jsonPath("$.batchId").isEmpty())
                .andExpect(jsonPath("$.batchName").isEmpty());
    }

    @Test void representativeReceivesOnlyTheirAssignedBatchContext() throws Exception {
        var batch = new Batch(UUID.randomUUID(), "Software Engineering 2026", "2026",
                new Degree(UUID.randomUUID(), "Software Engineering", faculty));
        user.setBatch(batch);
        user.setRole(Role.MAIN_REP);
        mvc.perform(get("/api/v1/session").header("Authorization", "Bearer " + jwt.generateToken(user)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.role").value("MAIN_REP"))
                .andExpect(jsonPath("$.batchId").value(batch.getId().toString()))
                .andExpect(jsonPath("$.batchName").value("Software Engineering 2026"));
    }

    @Test void mainRepReceivesOnlyTheirCurrentAssignedBatchId() throws Exception {
        Batch batch = new Batch(UUID.randomUUID(), "Batch 24", "2024",
                new Degree(UUID.randomUUID(), "Computing", faculty));
        user.setRole(Role.MAIN_REP);
        user.setBatch(batch);

        mvc.perform(get("/api/v1/session").header("Authorization", "Bearer " + jwt.generateToken(user)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.batchId").value(batch.getId().toString()))
                .andExpect(jsonPath("$.batchName").value("Batch 24"));
    }

    @Test void studentReceivesTheirAssignedBatchContext() throws Exception {
        var batch = new Batch(UUID.randomUUID(), "Software Engineering 2026", "2026",
                new Degree(UUID.randomUUID(), "Software Engineering", faculty));
        user.setRole(Role.STUDENT);
        user.setBatch(batch);
        mvc.perform(get("/api/v1/session").header("Authorization", "Bearer " + jwt.generateToken(user)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.role").value("STUDENT"))
                .andExpect(jsonPath("$.facultyId").value(faculty.getId().toString()))
                .andExpect(jsonPath("$.batchId").value(batch.getId().toString()))
                .andExpect(jsonPath("$.batchName").value("Software Engineering 2026"));
    }

    @Test void liveRoleAndFacultyOverrideOldJwtAndClientParameters() throws Exception {
        user.setRole(Role.SYSTEM_ADMIN);
        String token = jwt.generateToken(user);
        user.setRole(Role.FACULTY_ADMIN);
        mvc.perform(get("/api/v1/session").param("email", "other@session.test")
                        .param("facultyId", UUID.randomUUID().toString()).header("Authorization", "Bearer " + token))
                .andExpect(status().isOk()).andExpect(jsonPath("$.role").value("FACULTY_ADMIN"))
                .andExpect(jsonPath("$.facultyId").value(faculty.getId().toString()));
        verify(users).findWithOrganizationByEmailIgnoreCase(user.getEmail());
    }

    @Test void missingAndMalformedJwtReturn401() throws Exception {
        mvc.perform(get("/api/v1/session")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/session").header("Authorization", "Bearer invalid")).andExpect(status().isUnauthorized());
    }

    @Test void disabledAccountReturns401() throws Exception {
        String token = jwt.generateToken(user); user.setActivated(false);
        mvc.perform(get("/api/v1/session").header("Authorization", "Bearer " + token)).andExpect(status().isUnauthorized());
        verify(users, never()).findWithOrganizationByEmailIgnoreCase(anyString());
    }

    @Test void disappearedAccountReturns401() throws Exception {
        String token = jwt.generateToken(user);
        when(users.findWithOrganizationByEmailIgnoreCase(user.getEmail())).thenReturn(Optional.empty());
        mvc.perform(get("/api/v1/session").header("Authorization", "Bearer " + token)).andExpect(status().isUnauthorized());
    }
}
