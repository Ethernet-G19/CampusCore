package com.campuscore.backend.service;

import com.campuscore.backend.dto.PollRequestDto;
import com.campuscore.backend.dto.PollResultsDto;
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
import com.campuscore.backend.exception.DuplicateResourceException;
import com.campuscore.backend.exception.InvalidOperationException;
import com.campuscore.backend.exception.NoticeValidationException;
import com.campuscore.backend.exception.ResourceNotFoundException;
import com.campuscore.backend.repository.PollOptionRepository;
import com.campuscore.backend.repository.PollRepository;
import com.campuscore.backend.repository.PollVoteRepository;
import com.campuscore.backend.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.AccessDeniedException;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class PollServiceTest {

    private static final String EMAIL = "voter@campus.edu";

    @Mock private PollRepository pollRepository;
    @Mock private PollOptionRepository pollOptionRepository;
    @Mock private PollVoteRepository pollVoteRepository;
    @Mock private UserRepository userRepository;
    @InjectMocks private PollService pollService;

    private Faculty computing;
    private Faculty science;
    private Batch aiB24;
    private Batch itB24;
    private Batch aiB25;
    private Notice cohortNotice;
    private Poll poll;
    private PollOption yes;
    private PollOption no;

    @BeforeEach
    void setUp() {
        computing = new Faculty(UUID.randomUUID(), "Computing");
        science = new Faculty(UUID.randomUUID(), "Science");
        aiB24 = batch(computing, "AI", "B24");
        itB24 = batch(computing, "IT", "B24");
        aiB25 = batch(computing, "AI", "B25");

        cohortNotice = new Notice();
        cohortNotice.setId(UUID.randomUUID());
        cohortNotice.setAudience(NoticeAudience.BATCH);
        cohortNotice.setCategory(NoticeCategory.ACADEMIC);
        cohortNotice.setFaculty(computing);
        cohortNotice.setBatchNumber("B24");
        cohortNotice.setAuthor(user(Role.MAIN_REP, computing, aiB24));

        poll = new Poll(cohortNotice, "Who should represent B24?", Instant.now().plus(1, ChronoUnit.DAYS));
        poll.setId(UUID.randomUUID());
        yes = new PollOption(poll, "Yes", (short) 0);
        yes.setId(UUID.randomUUID());
        no = new PollOption(poll, "No", (short) 1);
        no.setId(UUID.randomUUID());

        when(pollRepository.findById(poll.getId())).thenReturn(Optional.of(poll));
        when(pollRepository.findByIdForUpdate(poll.getId())).thenReturn(Optional.of(poll));
        when(pollOptionRepository.findById(yes.getId())).thenReturn(Optional.of(yes));
        when(pollOptionRepository.findById(no.getId())).thenReturn(Optional.of(no));
        when(pollOptionRepository.findByPollIdOrderBySortOrderAsc(poll.getId())).thenReturn(List.of(yes, no));
        when(pollVoteRepository.countVotesByOption(poll.getId())).thenReturn(new ArrayList<>());
        when(pollVoteRepository.findByPollIdAndUserId(any(UUID.class), any(UUID.class))).thenReturn(Optional.empty());
        when(pollVoteRepository.existsByPollIdAndUserId(any(UUID.class), any(UUID.class))).thenReturn(false);
        when(pollVoteRepository.saveAndFlush(any(PollVote.class))).thenAnswer(call -> call.getArgument(0));
        when(pollRepository.save(any(Poll.class))).thenAnswer(call -> call.getArgument(0));
        when(pollOptionRepository.save(any(PollOption.class))).thenAnswer(call -> call.getArgument(0));
    }

    // ---------- creating a poll ----------

    @Test
    void createPollTrimsInputAndSavesOptionsInOrder() {
        Instant deadline = Instant.now().plus(2, ChronoUnit.DAYS);

        Poll created = pollService.createPoll(cohortNotice,
                new PollRequestDto("  Pick one  ", deadline, List.of(" Yes ", "No")));

        assertSame(cohortNotice, created.getNotice());
        assertEquals("Pick one", created.getQuestion());
        assertEquals(deadline, created.getClosesAt());
        ArgumentCaptor<PollOption> captor = ArgumentCaptor.forClass(PollOption.class);
        verify(pollOptionRepository, times(2)).save(captor.capture());
        assertEquals("Yes", captor.getAllValues().get(0).getOptionText());
        assertEquals(0, captor.getAllValues().get(0).getSortOrder());
        assertEquals("No", captor.getAllValues().get(1).getOptionText());
        assertEquals(1, captor.getAllValues().get(1).getSortOrder());
    }

    @Test
    void invalidPollsAreRejectedBeforeAnythingIsSaved() {
        Instant future = Instant.now().plus(1, ChronoUnit.DAYS);
        List<PollRequestDto> invalid = List.of(
                new PollRequestDto("Q", future, null),
                new PollRequestDto("Q", future, List.of("Only one")),
                new PollRequestDto("Q", future, List.of("1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11")),
                new PollRequestDto("Q", future, List.of("Yes", "  ")),
                new PollRequestDto("Q", future, List.of("Yes", "yes")),
                new PollRequestDto("  ", future, List.of("Yes", "No")),
                new PollRequestDto(null, future, List.of("Yes", "No")),
                new PollRequestDto("Q", null, List.of("Yes", "No")),
                new PollRequestDto("Q", Instant.now().minusSeconds(60), List.of("Yes", "No")));

        for (PollRequestDto dto : invalid) {
            assertThrows(NoticeValidationException.class, () -> pollService.createPoll(cohortNotice, dto));
        }
        verify(pollRepository, never()).save(any());
        verify(pollOptionRepository, never()).save(any());
    }

    // ---------- voting ----------

    @Test
    void studentOfAnotherDegreeInTheCohortVotesAndSeesOwnChoice() {
        User student = actor(Role.STUDENT, computing, itB24);
        when(pollVoteRepository.findByPollIdAndUserId(poll.getId(), student.getId()))
                .thenReturn(Optional.of(new PollVote(poll, yes, student)));
        when(pollVoteRepository.countVotesByOption(poll.getId())).thenReturn(counts(yes.getId(), 1L));

        PollResultsDto results = pollService.vote(poll.getId(), yes.getId(), EMAIL);

        verify(pollVoteRepository).saveAndFlush(argThat(vote -> vote.getPoll() == poll
                && vote.getOption() == yes && vote.getUser() == student));
        assertEquals(1L, results.totalVotes());
        assertEquals(yes.getId(), results.myVoteOptionId());
        assertEquals(100.0, results.options().get(0).percentage(), 0.001);
    }

    @Test
    void studentOutsideTheAudienceGetsNotFoundAndNothingIsSaved() {
        actor(Role.STUDENT, computing, aiB25);

        assertThrows(ResourceNotFoundException.class, () -> pollService.vote(poll.getId(), yes.getId(), EMAIL));
        verify(pollVoteRepository, never()).saveAndFlush(any());
    }

    @Test
    void studentOfAnotherFacultyWithTheSameBatchNumberGetsNotFound() {
        actor(Role.STUDENT, science, batch(science, "Physics", "B24"));

        assertThrows(ResourceNotFoundException.class, () -> pollService.vote(poll.getId(), yes.getId(), EMAIL));
        verify(pollVoteRepository, never()).saveAndFlush(any());
    }

    @Test
    void unknownPollIsNotFound() {
        actor(Role.STUDENT, computing, aiB24);

        assertThrows(ResourceNotFoundException.class,
                () -> pollService.vote(UUID.randomUUID(), yes.getId(), EMAIL));
    }

    @Test
    void systemAdminCannotVote() {
        actor(Role.SYSTEM_ADMIN, null, null);

        assertThrows(AccessDeniedException.class, () -> pollService.vote(poll.getId(), yes.getId(), EMAIL));
        verify(pollVoteRepository, never()).saveAndFlush(any());
    }

    @Test
    void optionFromAnotherPollOrUnknownOptionIsRejected() {
        actor(Role.STUDENT, computing, aiB24);
        Poll other = new Poll(cohortNotice, "Other", Instant.now().plus(1, ChronoUnit.DAYS));
        other.setId(UUID.randomUUID());
        PollOption foreign = new PollOption(other, "Foreign", (short) 0);
        foreign.setId(UUID.randomUUID());
        when(pollOptionRepository.findById(foreign.getId())).thenReturn(Optional.of(foreign));

        assertThrows(NoticeValidationException.class,
                () -> pollService.vote(poll.getId(), foreign.getId(), EMAIL));
        assertThrows(NoticeValidationException.class,
                () -> pollService.vote(poll.getId(), UUID.randomUUID(), EMAIL));
        verify(pollVoteRepository, never()).saveAndFlush(any());
    }

    @Test
    void closedPollRejectsVotes() {
        actor(Role.STUDENT, computing, aiB24);
        poll.setClosedAt(Instant.now());

        assertThrows(InvalidOperationException.class, () -> pollService.vote(poll.getId(), yes.getId(), EMAIL));
        verify(pollVoteRepository, never()).saveAndFlush(any());
    }

    @Test
    void pollPastItsDeadlineRejectsVotes() {
        actor(Role.STUDENT, computing, aiB24);
        poll.setClosesAt(Instant.now().minusSeconds(60));

        assertThrows(InvalidOperationException.class, () -> pollService.vote(poll.getId(), yes.getId(), EMAIL));
        verify(pollVoteRepository, never()).saveAndFlush(any());
    }

    @Test
    void secondVoteIsAConflict() {
        User student = actor(Role.STUDENT, computing, aiB24);
        when(pollVoteRepository.existsByPollIdAndUserId(poll.getId(), student.getId())).thenReturn(true);

        assertThrows(DuplicateResourceException.class, () -> pollService.vote(poll.getId(), yes.getId(), EMAIL));
        verify(pollVoteRepository, never()).saveAndFlush(any());
    }

    @Test
    void duplicateCaughtOnlyByTheDatabaseIsStillAConflict() {
        actor(Role.STUDENT, computing, aiB24);
        when(pollVoteRepository.saveAndFlush(any(PollVote.class)))
                .thenThrow(new DataIntegrityViolationException("uq_poll_vote_user"));

        assertThrows(DuplicateResourceException.class, () -> pollService.vote(poll.getId(), yes.getId(), EMAIL));
    }

    // ---------- results ----------

    @Test
    void resultsShowCountsAndPercentagesWithoutAnyVoterIdentity() {
        actor(Role.STUDENT, computing, aiB24);
        when(pollVoteRepository.countVotesByOption(poll.getId())).thenReturn(counts(yes.getId(), 3L, no.getId(), 1L));

        PollResultsDto results = pollService.results(poll.getId(), EMAIL);

        assertEquals(4L, results.totalVotes());
        assertEquals(75.0, results.options().get(0).percentage(), 0.001);
        assertEquals(25.0, results.options().get(1).percentage(), 0.001);
        assertNull(results.myVoteOptionId());
        assertTrue(results.open());
    }

    @Test
    void resultsWithNoVotesAreZeroAndNeverNaN() {
        actor(Role.STUDENT, computing, aiB24);

        PollResultsDto results = pollService.results(poll.getId(), EMAIL);

        assertEquals(0L, results.totalVotes());
        assertEquals(0.0, results.options().get(0).percentage(), 0.001);
        assertEquals(0.0, results.options().get(1).percentage(), 0.001);
    }

    @Test
    void resultsForSomeoneOutsideTheAudienceAreNotFound() {
        actor(Role.STUDENT, computing, aiB25);

        assertThrows(ResourceNotFoundException.class, () -> pollService.results(poll.getId(), EMAIL));
    }

    // ---------- closing ----------

    @Test
    void authorCanClosePoll() {
        User rep = actor(Role.MAIN_REP, computing, aiB24);
        cohortNotice.setAuthor(rep);

        PollResultsDto results = pollService.close(poll.getId(), EMAIL);

        assertNotNull(poll.getClosedAt());
        assertFalse(results.open());
    }

    @Test
    void anotherStudentWhoCanSeeThePollCannotCloseIt() {
        actor(Role.STUDENT, computing, itB24);

        assertThrows(AccessDeniedException.class, () -> pollService.close(poll.getId(), EMAIL));
        assertNull(poll.getClosedAt());
    }

    @Test
    void outsiderGetsNotFoundWhenClosing() {
        actor(Role.STUDENT, computing, aiB25);

        assertThrows(ResourceNotFoundException.class, () -> pollService.close(poll.getId(), EMAIL));
        assertNull(poll.getClosedAt());
    }

    @Test
    void systemAdminCanClose() {
        actor(Role.SYSTEM_ADMIN, null, null);

        pollService.close(poll.getId(), EMAIL);

        assertNotNull(poll.getClosedAt());
    }

    @Test
    void facultyAdminOfTheNoticeFacultyCanClose() {
        actor(Role.FACULTY_ADMIN, computing, null);

        pollService.close(poll.getId(), EMAIL);

        assertNotNull(poll.getClosedAt());
    }

    @Test
    void facultyAdminOfAnotherFacultyGetsNotFoundWhenClosing() {
        actor(Role.FACULTY_ADMIN, science, null);

        assertThrows(ResourceNotFoundException.class, () -> pollService.close(poll.getId(), EMAIL));
        assertNull(poll.getClosedAt());
    }

    @Test
    void closingAnAlreadyClosedPollIsRejected() {
        actor(Role.SYSTEM_ADMIN, null, null);
        poll.setClosedAt(Instant.now());

        assertThrows(InvalidOperationException.class, () -> pollService.close(poll.getId(), EMAIL));
    }

    // ---------- helpers ----------

    private List<Object[]> counts(Object... idCountPairs) {
        List<Object[]> rows = new ArrayList<>();
        for (int i = 0; i < idCountPairs.length; i += 2) {
            rows.add(new Object[]{idCountPairs[i], idCountPairs[i + 1]});
        }
        return rows;
    }

    private User actor(Role role, Faculty faculty, Batch batch) {
        User actor = user(role, faculty, batch);
        actor.setEmail(EMAIL);
        when(userRepository.findWithOrganizationByEmailIgnoreCase(EMAIL)).thenReturn(Optional.of(actor));
        return actor;
    }

    private User user(Role role, Faculty faculty, Batch batch) {
        User user = new User();
        user.setId(UUID.randomUUID());
        user.setEmail(UUID.randomUUID() + "@campus.edu");
        user.setFirstName("Test");
        user.setLastName(role.name());
        user.setRole(role);
        user.setFaculty(faculty);
        user.setBatch(batch);
        return user;
    }

    private Batch batch(Faculty faculty, String degreeName, String batchNumber) {
        Degree degree = new Degree(UUID.randomUUID(), degreeName, faculty);
        return new Batch(UUID.randomUUID(), degreeName + "-" + batchNumber, "2024", batchNumber, degree);
    }
}