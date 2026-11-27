package com.campuscore.backend.security;

import com.campuscore.backend.config.SecurityConfig;
import com.campuscore.backend.controller.NoticeController;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.Notice;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.repository.BatchRepository;
import com.campuscore.backend.repository.DegreeRepository;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.exception.GlobalExceptionHandler;
import com.campuscore.backend.repository.FacultyRepository;
import com.campuscore.backend.repository.NoticeRepository;
import com.campuscore.backend.repository.UserRepository;
import com.campuscore.backend.service.NoticeService;
import com.campuscore.backend.service.PollService;
import com.campuscore.backend.repository.PollRepository;
import com.campuscore.backend.repository.PollOptionRepository;
import com.campuscore.backend.repository.PollVoteRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.web.FilterChainProxy;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.junit.jupiter.web.SpringJUnitWebConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;

import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Real controller, service, JWT filter, account lookup, and security configuration; only storage is mocked. */
@SpringJUnitWebConfig(NoticeEndpointSecurityTest.Config.class)
class NoticeEndpointSecurityTest {

    @TestConfiguration
    @EnableWebMvc
    @Import({SecurityConfig.class, JwtAuthenticationFilter.class, JwtService.class,
            UserDetailsServiceImpl.class, NoticeController.class, NoticeService.class, PollService.class, GlobalExceptionHandler.class})
    static class Config {
        @Bean UserRepository users() { return mock(UserRepository.class); }
        @Bean FacultyRepository faculties() { return mock(FacultyRepository.class); }
        @Bean NoticeRepository notices() { return mock(NoticeRepository.class); }
        @Bean DegreeRepository degrees() { return mock(DegreeRepository.class); }
        @Bean BatchRepository batches() { return mock(BatchRepository.class); }
        @Bean PollRepository polls() { return mock(PollRepository.class); }
        @Bean PollOptionRepository pollOptions() { return mock(PollOptionRepository.class); }
        @Bean PollVoteRepository pollVotes() { return mock(PollVoteRepository.class); }
    }

    @DynamicPropertySource
    static void jwtProperties(DynamicPropertyRegistry properties) {
        byte[] key = new byte[64];
        new SecureRandom().nextBytes(key);
        String secret = Base64.getEncoder().encodeToString(key);
        properties.add("application.security.jwt.secret-key", () -> secret);
        properties.add("application.security.jwt.expiration", () -> 900000);
    }

    @Autowired private WebApplicationContext context;
    @Autowired private FilterChainProxy security;
    @Autowired private JwtService jwt;
    @Autowired private UserRepository users;
    @Autowired private FacultyRepository faculties;
    @Autowired private NoticeRepository notices;
    private final ObjectMapper json = new ObjectMapper().findAndRegisterModules();

    private MockMvc mvc;
    private Faculty facultyA;
    private Faculty facultyB;
    private final Map<String, User> accounts = new HashMap<>();
    private final List<Notice> savedNotices = new ArrayList<>();

    @BeforeEach
    void setUp() {
        reset(users, faculties, notices);
        accounts.clear();
        savedNotices.clear();
        facultyA = new Faculty(UUID.randomUUID(), "Faculty A");
        facultyB = new Faculty(UUID.randomUUID(), "Faculty B");
        when(users.findByEmailIgnoreCase(anyString()))
                .thenAnswer(call -> Optional.ofNullable(accounts.get(call.getArgument(0))));
        when(users.findWithOrganizationByEmailIgnoreCase(anyString()))
                .thenAnswer(call -> Optional.ofNullable(accounts.get(call.getArgument(0))));
        when(faculties.findById(any(UUID.class))).thenAnswer(call -> {
            UUID id = call.getArgument(0);
            return id.equals(facultyA.getId()) ? Optional.of(facultyA)
                    : id.equals(facultyB.getId()) ? Optional.of(facultyB) : Optional.empty();
        });
        when(notices.save(any(Notice.class))).thenAnswer(call -> {
            Notice notice = call.getArgument(0);
            notice.setId(UUID.randomUUID());
            savedNotices.add(notice);
            return notice;
        });
        mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(security).build();
    }

    @ParameterizedTest
    @EnumSource(Role.class)
    void generalPublicationChecksEveryRole(Role role) throws Exception {
        User actor = account(role, facultyA);
        publish(actor, body("GENERAL", null))
                .andExpect(status().is(role == Role.SYSTEM_ADMIN ? 201 : 403));
        assertEquals(role == Role.SYSTEM_ADMIN ? 1 : 0, savedNotices.size());
    }

    @ParameterizedTest
    @EnumSource(Role.class)
    void ownFacultyPublicationChecksEveryRole(Role role) throws Exception {
        User actor = account(role, facultyA);
        boolean allowed = role == Role.SYSTEM_ADMIN || role == Role.FACULTY_ADMIN;
        publish(actor, body("FACULTY", facultyA.getId())).andExpect(status().is(allowed ? 201 : 403));
        assertEquals(allowed ? 1 : 0, savedNotices.size());
    }

    @ParameterizedTest
    @EnumSource(Role.class)
    void crossFacultyPublicationChecksEveryRole(Role role) throws Exception {
        User actor = account(role, facultyA);
        publish(actor, body("FACULTY", facultyB.getId()))
                .andExpect(status().is(role == Role.SYSTEM_ADMIN ? 201 : 403));
        assertEquals(role == Role.SYSTEM_ADMIN ? 1 : 0, savedNotices.size());
    }

    @ParameterizedTest
    @EnumSource(Role.class)
    void everyAuthenticatedRoleCanReachNoticeReading(Role role) throws Exception {
        User actor = account(role, facultyA);
        when(notices.findAllByOrderByCreatedAtDesc()).thenReturn(List.of());
        when(notices.findByFacultyIsNullOrFaculty_IdOrderByCreatedAtDesc(facultyA.getId())).thenReturn(List.of());
        mvc.perform(get("/api/v1/notices").header("Authorization", bearer(actor)))
                .andExpect(status().isOk()).andExpect(content().json("[]"));
    }

    @Test
    void facultyAdminWithoutAssignedFacultyCannotPublish() throws Exception {
        publish(account(Role.FACULTY_ADMIN, null), body("FACULTY", facultyA.getId()))
                .andExpect(status().isForbidden());
        assertEquals(0, savedNotices.size());
    }

    @Test
    void unauthenticatedGetAndPostReturn401() throws Exception {
        mvc.perform(get("/api/v1/notices")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/notices").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(body("GENERAL", null))))
                .andExpect(status().isUnauthorized());
        verify(notices, never()).save(any());
    }

    @Test
    void invalidJwtReturns401() throws Exception {
        mvc.perform(get("/api/v1/notices").header("Authorization", "Bearer invalid"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void deactivatedAccountReturns401() throws Exception {
        User actor = account(Role.SYSTEM_ADMIN, null);
        actor.setActivated(false);
        publish(actor, body("GENERAL", null)).andExpect(status().isUnauthorized());
        assertEquals(0, savedNotices.size());
    }

    @Test
    void unknownFacultyReturns404() throws Exception {
        publish(account(Role.SYSTEM_ADMIN, null), body("FACULTY", UUID.randomUUID()))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.status").value(404));
        assertEquals(0, savedNotices.size());
    }

    @Test
    void bothInvalidAudienceFacultyCombinationsReturn400() throws Exception {
        User actor = account(Role.SYSTEM_ADMIN, null);
        publish(actor, body("GENERAL", facultyA.getId())).andExpect(status().isBadRequest());
        publish(actor, body("FACULTY", null)).andExpect(status().isBadRequest());
        assertEquals(0, savedNotices.size());
    }

    @Test
    void nullRequiredFieldsReturn400BeforeSaving() throws Exception {
        User actor = account(Role.SYSTEM_ADMIN, null);
        for (String field : List.of("title", "content", "category", "audience")) {
            Map<String, Object> request = body("GENERAL", null);
            request.put(field, null);
            publish(actor, request).andExpect(status().isBadRequest());
        }
        assertEquals(0, savedNotices.size());
    }

    @Test
    void invalidEnumsAndFacultyUuidReturn400() throws Exception {
        User actor = account(Role.SYSTEM_ADMIN, null);
        for (Map.Entry<String, String> invalid : Map.of(
                "category", "OTHER", "audience", "OTHER", "facultyId", "not-a-uuid").entrySet()) {
            Map<String, Object> request = body("GENERAL", null);
            request.put(invalid.getKey(), invalid.getValue());
            publish(actor, request).andExpect(status().isBadRequest());
        }
        assertEquals(0, savedNotices.size());
    }

    @Test
    void clientCannotSpoofAuthorIdentity() throws Exception {
        User actor = account(Role.SYSTEM_ADMIN, null);
        User victim = account(Role.STUDENT, facultyB);
        Map<String, Object> request = body("GENERAL", null);
        request.put("authorId", victim.getId());
        request.put("author", Map.of("id", victim.getId(), "email", victim.getEmail()));
        publish(actor, request).andExpect(status().isCreated())
                .andExpect(jsonPath("$.authorId").value(actor.getId().toString()));
        assertSame(actor, savedNotices.getFirst().getAuthor());
    }

    @ParameterizedTest
    @EnumSource(value = Role.class, names = {"MAIN_REP", "SUB_REP"})
    void repsReachTheServiceAndMayPublishTheirOwnCohortNotice(Role role) throws Exception {
        User rep = account(role, facultyA);
        Degree degree = new Degree(UUID.randomUUID(), "AI", facultyA);
        rep.setBatch(new Batch(UUID.randomUUID(), "AI-B24", "2024", "B24", degree));

        publish(rep, body("BATCH", null)).andExpect(status().isCreated());

        assertEquals(1, savedNotices.size());
        assertEquals("B24", savedNotices.getFirst().getBatchNumber());
        assertSame(facultyA, savedNotices.getFirst().getFaculty());
    }

    @ParameterizedTest
    @EnumSource(value = Role.class, names = {"SYSTEM_ADMIN", "FACULTY_ADMIN", "STUDENT"})
    void nonRepsCannotPublishBatchNoticesOverHttp(Role role) throws Exception {
        publish(account(role, facultyA), body("BATCH", null)).andExpect(status().isForbidden());
        assertEquals(0, savedNotices.size());
    }

    private User account(Role role, Faculty faculty) {
        User user = new User();
        user.setId(UUID.randomUUID());
        user.setEmail(user.getId() + "@noticeboard.test");
        user.setFirstName("Test");
        user.setLastName(role.name());
        user.setRole(role);
        user.setFaculty(faculty);
        user.setActivated(true);
        accounts.put(user.getEmail(), user);
        return user;
    }

    private Map<String, Object> body(String audience, UUID facultyId) {
        Map<String, Object> request = new HashMap<>();
        request.put("title", "Publication test");
        request.put("content", "Notice details");
        request.put("category", "ACADEMIC");
        request.put("audience", audience);
        request.put("facultyId", facultyId);
        return request;
    }

    private String bearer(User actor) { return "Bearer " + jwt.generateToken(actor); }

    private ResultActions publish(User actor, Map<String, Object> request) throws Exception {
        return mvc.perform(post("/api/v1/notices").header("Authorization", bearer(actor))
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(request)));
    }
}
