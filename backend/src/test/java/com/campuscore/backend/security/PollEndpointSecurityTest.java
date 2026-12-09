package com.campuscore.backend.security;

import com.campuscore.backend.config.SecurityConfig;
import com.campuscore.backend.controller.PollController;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.Notice;
import com.campuscore.backend.entity.Poll;
import com.campuscore.backend.entity.PollOption;
import com.campuscore.backend.entity.PollVote;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.NoticeAudience;
import com.campuscore.backend.enums.NoticeCategory;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.exception.GlobalExceptionHandler;
import com.campuscore.backend.repository.PollOptionRepository;
import com.campuscore.backend.repository.PollRepository;
import com.campuscore.backend.repository.PollVoteRepository;
import com.campuscore.backend.repository.UserRepository;
import com.campuscore.backend.service.PollService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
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
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Real controller, service, JWT filter and security config; only storage is mocked. */
@SpringJUnitWebConfig(PollEndpointSecurityTest.Config.class)
class PollEndpointSecurityTest {

    @TestConfiguration
    @EnableWebMvc
    @Import({SecurityConfig.class, JwtAuthenticationFilter.class, JwtService.class,
            UserDetailsServiceImpl.class, PollController.class, PollService.class, GlobalExceptionHandler.class})
    static class Config {
        @Bean UserRepository users() { return mock(UserRepository.class); }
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
    @Autowired private PollRepository polls;
    @Autowired private PollOptionRepository pollOptions;
    @Autowired private PollVoteRepository pollVotes;

    private MockMvc mvc;
    private Faculty computing;
    private Batch aiB24;
    private Batch itB24;
    private Batch aiB25;
    private User author;
    private Poll poll;
    private PollOption yes;
    private PollOption no;
    private final Map<String, User> accounts = new HashMap<>();
    private final List<PollVote> savedVotes = new ArrayList<>();

    @BeforeEach
    void setUp() {
        reset(users, polls, pollOptions, pollVotes);
        accounts.clear();
        savedVotes.clear();
        computing = new Faculty(UUID.randomUUID(), "Computing");
        aiB24 = batch("AI", "B24");
        itB24 = batch("IT", "B24");
        aiB25 = batch("AI", "B25");
        author = account(Role.MAIN_REP, aiB24);

        Notice notice = new Notice();
        notice.setId(UUID.randomUUID());
        notice.setAudience(NoticeAudience.BATCH);
        notice.setCategory(NoticeCategory.ACADEMIC);
        notice.setFaculty(computing);
        notice.setBatchNumber("B24");
        notice.setAuthor(author);

        poll = new Poll(notice, "Who leads B24?", Instant.now().plus(1, ChronoUnit.DAYS));
        poll.setId(UUID.randomUUID());
        yes = new PollOption(poll, "Yes", (short) 0);
        yes.setId(UUID.randomUUID());
        no = new PollOption(poll, "No", (short) 1);
        no.setId(UUID.randomUUID());

        when(users.findByEmailIgnoreCase(anyString()))
                .thenAnswer(call -> Optional.ofNullable(accounts.get(call.getArgument(0))));
        when(users.findWithOrganizationByEmailIgnoreCase(anyString()))
                .thenAnswer(call -> Optional.ofNullable(accounts.get(call.getArgument(0))));
        when(polls.findById(poll.getId())).thenReturn(Optional.of(poll));
        when(polls.findByIdForUpdate(poll.getId())).thenReturn(Optional.of(poll));
        when(polls.save(any(Poll.class))).thenAnswer(call -> call.getArgument(0));
        when(pollOptions.findById(yes.getId())).thenReturn(Optional.of(yes));
        when(pollOptions.findById(no.getId())).thenReturn(Optional.of(no));
        when(pollOptions.findByPollIdOrderBySortOrderAsc(poll.getId())).thenReturn(List.of(yes, no));
        when(pollVotes.countVotesByOption(poll.getId())).thenAnswer(call -> {
            Map<UUID, Long> counts = new HashMap<>();
            for (PollVote v : savedVotes) {
                counts.merge(v.getOption().getId(), 1L, Long::sum);
            }
            List<Object[]> rows = new ArrayList<>();
            counts.forEach((id, n) -> rows.add(new Object[]{id, n}));
            return rows;
        });
        when(pollVotes.existsByPollIdAndUserId(any(UUID.class), any(UUID.class))).thenAnswer(call ->
                savedVotes.stream().anyMatch(v -> v.getUser().getId().equals(call.getArgument(1))));
        when(pollVotes.findByPollIdAndUserId(any(UUID.class), any(UUID.class))).thenAnswer(call ->
                savedVotes.stream().filter(v -> v.getUser().getId().equals(call.getArgument(1))).findFirst());
        when(pollVotes.saveAndFlush(any(PollVote.class))).thenAnswer(call -> {
            PollVote vote = call.getArgument(0);
            savedVotes.add(vote);
            return vote;
        });
        mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(security).build();
    }

    @Test
    void noLoginReturns401OnEveryEndpoint() throws Exception {
        mvc.perform(post("/api/v1/polls/" + poll.getId() + "/votes")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"optionId\":\"" + yes.getId() + "\"}"))
                .andExpect(status().isUnauthorized());
        mvc.perform(patch("/api/v1/polls/" + poll.getId() + "/close")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/polls/" + poll.getId() + "/results")).andExpect(status().isUnauthorized());
        assertEquals(0, savedVotes.size());
    }

    @Test
    void studentInTheAudienceVotesAndSeesOwnChoice() throws Exception {
        User student = account(Role.STUDENT, itB24);

        vote(student, poll.getId(), yes.getId())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalVotes").value(1))
                .andExpect(jsonPath("$.myVoteOptionId").value(yes.getId().toString()));
        assertEquals(1, savedVotes.size());
    }

    @Test
    void outsidersGetNotFoundOnVoteResultsAndClose() throws Exception {
        User outsider = account(Role.STUDENT, aiB25);

        vote(outsider, poll.getId(), yes.getId()).andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/polls/" + poll.getId() + "/results").header("Authorization", bearer(outsider)))
                .andExpect(status().isNotFound());
        mvc.perform(patch("/api/v1/polls/" + poll.getId() + "/close").header("Authorization", bearer(outsider)))
                .andExpect(status().isNotFound());
        assertEquals(0, savedVotes.size());
        assertEquals(null, poll.getClosedAt());
    }

    @Test
    void secondVoteIsAConflict() throws Exception {
        User student = account(Role.STUDENT, aiB24);

        vote(student, poll.getId(), yes.getId()).andExpect(status().isOk());
        vote(student, poll.getId(), no.getId()).andExpect(status().isConflict());
        assertEquals(1, savedVotes.size());
    }

    @Test
    void systemAdminCannotVote() throws Exception {
        User admin = account(Role.SYSTEM_ADMIN, null);

        vote(admin, poll.getId(), yes.getId()).andExpect(status().isForbidden());
        assertEquals(0, savedVotes.size());
    }

    @Test
    void studentWhoCanSeeThePollCannotCloseIt() throws Exception {
        User student = account(Role.STUDENT, itB24);

        mvc.perform(patch("/api/v1/polls/" + poll.getId() + "/close").header("Authorization", bearer(student)))
                .andExpect(status().isForbidden());
        assertEquals(null, poll.getClosedAt());
    }

    @Test
    void authorClosesThePollAndLaterVotesAreConflicts() throws Exception {
        mvc.perform(patch("/api/v1/polls/" + poll.getId() + "/close").header("Authorization", bearer(author)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.open").value(false));
        assertNotNull(poll.getClosedAt());

        vote(account(Role.STUDENT, aiB24), poll.getId(), yes.getId()).andExpect(status().isConflict());
        assertEquals(0, savedVotes.size());
    }

    @Test
    void missingOptionIdReturns400() throws Exception {
        User student = account(Role.STUDENT, aiB24);

        mvc.perform(post("/api/v1/polls/" + poll.getId() + "/votes")
                        .header("Authorization", bearer(student))
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest());
        assertEquals(0, savedVotes.size());
    }

    private ResultActions vote(User actor, UUID pollId, UUID optionId) throws Exception {
        return mvc.perform(post("/api/v1/polls/" + pollId + "/votes")
                .header("Authorization", bearer(actor))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"optionId\":\"" + optionId + "\"}"));
    }

    private User account(Role role, Batch batch) {
        User user = new User();
        user.setId(UUID.randomUUID());
        user.setEmail(user.getId() + "@noticeboard.test");
        user.setFirstName("Test");
        user.setLastName(role.name());
        user.setRole(role);
        user.setFaculty(role == Role.SYSTEM_ADMIN ? null : computing);
        user.setBatch(batch);
        user.setActivated(true);
        accounts.put(user.getEmail(), user);
        return user;
    }

    private Batch batch(String degreeName, String batchNumber) {
        Degree degree = new Degree(UUID.randomUUID(), degreeName, computing);
        return new Batch(UUID.randomUUID(), degreeName + "-" + batchNumber, "2024", batchNumber, degree);
    }

    private String bearer(User actor) { return "Bearer " + jwt.generateToken(actor); }
}