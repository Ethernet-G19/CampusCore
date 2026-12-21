package com.campuscore.backend.service;

import com.campuscore.backend.dto.NoticeRequestDto;
import com.campuscore.backend.dto.NoticeResponseDto;
import com.campuscore.backend.dto.DegreeOptionDto;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.Notice;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.exception.ResourceNotFoundException;
import com.campuscore.backend.repository.BatchRepository;
import com.campuscore.backend.repository.DegreeRepository;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import com.campuscore.backend.enums.NoticeAudience;
import com.campuscore.backend.enums.NoticeCategory;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.exception.NoticeValidationException;
import com.campuscore.backend.repository.FacultyRepository;
import com.campuscore.backend.repository.NoticeRepository;
import com.campuscore.backend.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class NoticeServiceTest {

    private static final String ACTOR_EMAIL = "actor@campus.edu";

    @Mock private NoticeRepository noticeRepository;
    @Mock private UserRepository userRepository;
    @Mock private FacultyRepository facultyRepository;
    @Mock private DegreeRepository degreeRepository;
    @Mock private BatchRepository batchRepository;
    @Mock private PollService pollService;
    @Mock private com.campuscore.backend.repository.PollRepository pollRepository;
    @InjectMocks private NoticeService noticeService;

    private Faculty computing;
    private Faculty science;

    @BeforeEach
    void setUp() {
        computing = new Faculty(UUID.randomUUID(), "Computing");
        science = new Faculty(UUID.randomUUID(), "Science");
    }

    @Test
    void systemAdminSuccessfullyPublishesGeneralNoticeAndIsDerivedAsAuthor() {
        User admin = authorize(Role.SYSTEM_ADMIN, null);
        when(noticeRepository.save(any(Notice.class))).thenAnswer(call -> call.getArgument(0));

        NoticeResponseDto response = noticeService.publishNotice(new NoticeRequestDto(
                " Campus closed ", " Maintenance day ", NoticeCategory.CAMPUS_LIFE,
                NoticeAudience.GENERAL, null), ACTOR_EMAIL);

        ArgumentCaptor<Notice> captor = ArgumentCaptor.forClass(Notice.class);
        verify(noticeRepository).save(captor.capture());
        assertSame(admin, captor.getValue().getAuthor());
        assertNull(captor.getValue().getFaculty());
        assertEquals("Campus closed", response.getTitle());
    }

    @Test
    void facultyAdminSuccessfullyPublishesForAssignedFaculty() {
        User admin = authorize(Role.FACULTY_ADMIN, computing);
        when(facultyRepository.findById(computing.getId())).thenReturn(Optional.of(computing));
        when(noticeRepository.save(any(Notice.class))).thenAnswer(call -> call.getArgument(0));

        noticeService.publishNotice(new NoticeRequestDto("Exam", "Details", NoticeCategory.ACADEMIC,
                NoticeAudience.FACULTY, computing.getId()), ACTOR_EMAIL);

        verify(noticeRepository).save(argThat(notice -> notice.getAuthor() == admin
                && notice.getFaculty() == computing));
    }

    @Test
    void readOnlyRolesCannotPublish() {
        authorize(Role.STUDENT, computing);

        assertThrows(AccessDeniedException.class, () -> noticeService.publishNotice(
                new NoticeRequestDto("Title", "Content", NoticeCategory.ACADEMIC,
                        NoticeAudience.FACULTY, computing.getId()), ACTOR_EMAIL));
        verifyNoInteractions(facultyRepository, noticeRepository);
    }

    @Test
    void facultyAdminCannotPublishGeneralNotice() {
        authorize(Role.FACULTY_ADMIN, computing);

        assertThrows(AccessDeniedException.class, () -> noticeService.publishNotice(
                new NoticeRequestDto("Title", "Content", NoticeCategory.ACADEMIC,
                        NoticeAudience.GENERAL, null), ACTOR_EMAIL));
        verify(noticeRepository, never()).save(any());
    }

    @Test
    void facultyAdminCannotPublishToAnotherFaculty() {
        authorize(Role.FACULTY_ADMIN, computing);
        when(facultyRepository.findById(science.getId())).thenReturn(Optional.of(science));

        assertThrows(AccessDeniedException.class, () -> noticeService.publishNotice(
                new NoticeRequestDto("Title", "Content", NoticeCategory.ACADEMIC,
                        NoticeAudience.FACULTY, science.getId()), ACTOR_EMAIL));
        verify(noticeRepository, never()).save(any());
    }

    @Test
    void invalidAudienceFacultyCombinationsAreRejected() {
        authorize(Role.SYSTEM_ADMIN, null);

        assertThrows(NoticeValidationException.class, () -> noticeService.publishNotice(
                new NoticeRequestDto("Title", "Content", NoticeCategory.ACADEMIC,
                        NoticeAudience.GENERAL, computing.getId()), ACTOR_EMAIL));
        assertThrows(NoticeValidationException.class, () -> noticeService.publishNotice(
                new NoticeRequestDto("Title", "Content", NoticeCategory.ACADEMIC,
                        NoticeAudience.FACULTY, null), ACTOR_EMAIL));
        verify(noticeRepository, never()).save(any());
    }

    @Test
    void facultyUserReadsOnlyGeneralAndOwnFacultyNotices() {
        authorize(Role.STUDENT, computing);
        when(noticeRepository.findByFacultyIsNullOrFaculty_IdOrderByCreatedAtDesc(computing.getId()))
                .thenReturn(List.of());

        noticeService.getNotices(null, ACTOR_EMAIL);

        verify(noticeRepository).findByFacultyIsNullOrFaculty_IdOrderByCreatedAtDesc(computing.getId());
        verify(noticeRepository, never()).findAllByOrderByCreatedAtDesc();
    }

    @Test
    void categoryFilterIsCombinedWithFacultyIsolation() {
        authorize(Role.STUDENT, computing);
        when(noticeRepository.findByCategoryAndFacultyIsNullOrCategoryAndFaculty_IdOrderByCreatedAtDesc(
                NoticeCategory.ACADEMIC, NoticeCategory.ACADEMIC, computing.getId()))
                .thenReturn(List.of());

        noticeService.getNotices(NoticeCategory.ACADEMIC, ACTOR_EMAIL);

        verify(noticeRepository).findByCategoryAndFacultyIsNullOrCategoryAndFaculty_IdOrderByCreatedAtDesc(
                NoticeCategory.ACADEMIC, NoticeCategory.ACADEMIC, computing.getId());
        verify(noticeRepository, never()).findByCategoryOrderByCreatedAtDesc(any());
    }

    @Test
    void systemAdminCanReadAllNoticesWithCategoryFilter() {
        authorize(Role.SYSTEM_ADMIN, null);
        when(noticeRepository.findByCategoryOrderByCreatedAtDesc(NoticeCategory.CAMPUS_LIFE))
                .thenReturn(List.of());

        noticeService.getNotices(NoticeCategory.CAMPUS_LIFE, ACTOR_EMAIL);

        verify(noticeRepository).findByCategoryOrderByCreatedAtDesc(NoticeCategory.CAMPUS_LIFE);
    }

        @Test
    void mainRepPublishesBatchNoticeScopedFromOwnAccount() {
        Batch own = cohortBatch(computing, "AI", "B24");
        User rep = authorizeRep(Role.MAIN_REP, own);
        when(noticeRepository.save(any(Notice.class))).thenAnswer(call -> call.getArgument(0));

        noticeService.publishNotice(new NoticeRequestDto("Orientation", "All B24 attend",
                NoticeCategory.ACADEMIC, NoticeAudience.BATCH, null), ACTOR_EMAIL);

        ArgumentCaptor<Notice> captor = ArgumentCaptor.forClass(Notice.class);
        verify(noticeRepository).save(captor.capture());
        Notice saved = captor.getValue();
        assertSame(rep, saved.getAuthor());
        assertSame(computing, saved.getFaculty());
        assertEquals("B24", saved.getBatchNumber());
        assertNull(saved.getDegree());
        assertNull(saved.getBatch());
    }

    @Test
    void subRepPublishesDegreeBatchNoticeForOwnDegree() {
        Batch own = cohortBatch(computing, "AI", "B24");
        authorizeRep(Role.SUB_REP, own);
        Degree degree = own.getDegree();
        when(degreeRepository.findById(degree.getId())).thenReturn(Optional.of(degree));
        when(batchRepository.findByDegreeIdAndBatchNumber(degree.getId(), "B24")).thenReturn(List.of(own));
        when(noticeRepository.save(any(Notice.class))).thenAnswer(call -> call.getArgument(0));

        noticeService.publishNotice(new NoticeRequestDto("Lab", "AI lab tomorrow",
                NoticeCategory.ACADEMIC, NoticeAudience.DEGREE_BATCH, null, degree.getId()), ACTOR_EMAIL);

        verify(noticeRepository).save(argThat(notice -> notice.getFaculty() == computing
                && notice.getDegree() == degree && notice.getBatch() == own
                && notice.getBatchNumber() == null));
    }

    @Test
    void repCanTargetSiblingDegreeOfOwnCohort() {
        authorizeRep(Role.MAIN_REP, cohortBatch(computing, "AI", "B24"));
        Batch sibling = cohortBatch(computing, "IT", "B24");
        Degree itDegree = sibling.getDegree();
        when(degreeRepository.findById(itDegree.getId())).thenReturn(Optional.of(itDegree));
        when(batchRepository.findByDegreeIdAndBatchNumber(itDegree.getId(), "B24")).thenReturn(List.of(sibling));
        when(noticeRepository.save(any(Notice.class))).thenAnswer(call -> call.getArgument(0));

        noticeService.publishNotice(new NoticeRequestDto("IT lab", "Details",
                NoticeCategory.ACADEMIC, NoticeAudience.DEGREE_BATCH, null, itDegree.getId()), ACTOR_EMAIL);

        verify(noticeRepository).save(argThat(notice -> notice.getBatch() == sibling
                && notice.getDegree() == itDegree));
    }
    @Test
    void subRepCannotTargetSiblingDegreeOfOwnCohort() {
        authorizeRep(Role.SUB_REP, cohortBatch(computing, "AI", "B24"));
        Batch sibling = cohortBatch(computing, "IT", "B24");
        Degree itDegree = sibling.getDegree();
        when(degreeRepository.findById(itDegree.getId())).thenReturn(Optional.of(itDegree));
        when(batchRepository.findByDegreeIdAndBatchNumber(itDegree.getId(), "B24")).thenReturn(List.of(sibling));

        assertThrows(AccessDeniedException.class, () -> noticeService.publishNotice(
                new NoticeRequestDto("IT lab", "Details", NoticeCategory.ACADEMIC,
                        NoticeAudience.DEGREE_BATCH, null, itDegree.getId()), ACTOR_EMAIL));
        verify(noticeRepository, never()).save(any());
    }

    @Test
    void repCannotPublishGeneralOrFacultyNotices() {
        authorizeRep(Role.MAIN_REP, cohortBatch(computing, "AI", "B24"));

        assertThrows(AccessDeniedException.class, () -> noticeService.publishNotice(
                new NoticeRequestDto("T", "C", NoticeCategory.ACADEMIC,
                        NoticeAudience.GENERAL, null), ACTOR_EMAIL));
        assertThrows(AccessDeniedException.class, () -> noticeService.publishNotice(
                new NoticeRequestDto("T", "C", NoticeCategory.ACADEMIC,
                        NoticeAudience.FACULTY, computing.getId()), ACTOR_EMAIL));
        verify(noticeRepository, never()).save(any());
    }

    @Test
    void repWithoutBatchNumberCannotPublishBatchNotices() {
        authorizeRep(Role.SUB_REP, cohortBatch(computing, "AI", null));

        assertThrows(AccessDeniedException.class, () -> noticeService.publishNotice(
                new NoticeRequestDto("T", "C", NoticeCategory.ACADEMIC,
                        NoticeAudience.BATCH, null), ACTOR_EMAIL));
        verify(noticeRepository, never()).save(any());
    }

    @Test
    void repCannotTargetDegreeOfAnotherFaculty() {
        authorizeRep(Role.MAIN_REP, cohortBatch(computing, "AI", "B24"));
        Degree foreign = new Degree(UUID.randomUUID(), "Physics", science);
        when(degreeRepository.findById(foreign.getId())).thenReturn(Optional.of(foreign));

        assertThrows(ResourceNotFoundException.class, () -> noticeService.publishNotice(
                new NoticeRequestDto("T", "C", NoticeCategory.ACADEMIC,
                        NoticeAudience.DEGREE_BATCH, null, foreign.getId()), ACTOR_EMAIL));
        verify(noticeRepository, never()).save(any());
        verifyNoInteractions(batchRepository);
    }

    @Test
    void repCannotTargetDegreeWithoutMatchingBatch() {
        authorizeRep(Role.MAIN_REP, cohortBatch(computing, "AI", "B24"));
        Degree degree = new Degree(UUID.randomUUID(), "ITM", computing);
        when(degreeRepository.findById(degree.getId())).thenReturn(Optional.of(degree));
        when(batchRepository.findByDegreeIdAndBatchNumber(degree.getId(), "B24")).thenReturn(List.of());

        assertThrows(NoticeValidationException.class, () -> noticeService.publishNotice(
                new NoticeRequestDto("T", "C", NoticeCategory.ACADEMIC,
                        NoticeAudience.DEGREE_BATCH, null, degree.getId()), ACTOR_EMAIL));
        verify(noticeRepository, never()).save(any());
    }

    @Test
    void batchNoticesMustUseAcademicCategory() {
        authorizeRep(Role.MAIN_REP, cohortBatch(computing, "AI", "B24"));

        assertThrows(NoticeValidationException.class, () -> noticeService.publishNotice(
                new NoticeRequestDto("T", "C", NoticeCategory.CAMPUS_LIFE,
                        NoticeAudience.BATCH, null), ACTOR_EMAIL));
        verify(noticeRepository, never()).save(any());
    }

    @Test
    void batchNoticeRejectsSpoofedFaculty() {
        authorizeRep(Role.MAIN_REP, cohortBatch(computing, "AI", "B24"));

        assertThrows(NoticeValidationException.class, () -> noticeService.publishNotice(
                new NoticeRequestDto("T", "C", NoticeCategory.ACADEMIC,
                        NoticeAudience.BATCH, science.getId()), ACTOR_EMAIL));
        verify(noticeRepository, never()).save(any());
    }

    @ParameterizedTest
    @EnumSource(value = Role.class, names = {"SYSTEM_ADMIN", "FACULTY_ADMIN", "STUDENT"})
    void nonRepsCannotPublishBatchNotices(Role role) {
        authorize(role, computing);

        assertThrows(AccessDeniedException.class, () -> noticeService.publishNotice(
                new NoticeRequestDto("T", "C", NoticeCategory.ACADEMIC,
                        NoticeAudience.BATCH, null), ACTOR_EMAIL));
        assertThrows(AccessDeniedException.class, () -> noticeService.publishNotice(
                new NoticeRequestDto("T", "C", NoticeCategory.ACADEMIC,
                        NoticeAudience.DEGREE_BATCH, null, UUID.randomUUID()), ACTOR_EMAIL));
        verify(noticeRepository, never()).save(any());
    }

    @Test
    void repNoticeWithPollCreatesThePollAndReturnsASummary() {
        authorizeRep(Role.MAIN_REP, cohortBatch(computing, "AI", "B24"));
        when(noticeRepository.save(any(Notice.class))).thenAnswer(call -> {
            Notice n = call.getArgument(0);
            n.setId(UUID.randomUUID());
            return n;
        });
        com.campuscore.backend.dto.PollRequestDto pollRequest = new com.campuscore.backend.dto.PollRequestDto(
                "Who leads?", java.time.Instant.now().plusSeconds(3600), List.of("A", "B"));
        com.campuscore.backend.entity.Poll created = new com.campuscore.backend.entity.Poll(
                new Notice(), "Who leads?", pollRequest.getClosesAt());
        created.setId(UUID.randomUUID());
        when(pollService.createPoll(any(Notice.class), any())).thenReturn(created);
        NoticeRequestDto request = new NoticeRequestDto("Vote", "Please vote",
                NoticeCategory.ACADEMIC, NoticeAudience.BATCH, null);
        request.setPoll(pollRequest);

        NoticeResponseDto response = noticeService.publishNotice(request, ACTOR_EMAIL);

        verify(pollService, times(1)).createPoll(any(Notice.class), eq(pollRequest));
        assertNotNull(response.getPoll());
        assertEquals("Who leads?", response.getPoll().question());
    }

    @Test
    void invalidPollErrorReachesTheCallerSoTheTransactionRollsBack() {
        authorizeRep(Role.MAIN_REP, cohortBatch(computing, "AI", "B24"));
        when(noticeRepository.save(any(Notice.class))).thenAnswer(call -> call.getArgument(0));
        when(pollService.createPoll(any(Notice.class), any()))
                .thenThrow(new NoticeValidationException("A poll needs between 2 and 10 options"));
        NoticeRequestDto request = new NoticeRequestDto("Vote", "Please vote",
                NoticeCategory.ACADEMIC, NoticeAudience.BATCH, null);
        request.setPoll(new com.campuscore.backend.dto.PollRequestDto("Q", null, List.of("only")));

        assertThrows(NoticeValidationException.class, () -> noticeService.publishNotice(request, ACTOR_EMAIL));
    }

    // ---- delete notices (reps only) ----

    @Test
    void mainRepDeletesSiblingDegreeNoticeAndItsPollBeforeTheNoticeRow() {
        authorizeRep(Role.MAIN_REP, cohortBatch(computing, "AI", "B24"));
        Notice notice = batchNotice(NoticeAudience.DEGREE_BATCH, computing, cohortBatch(computing, "IT", "B24"));
        when(noticeRepository.findById(notice.getId())).thenReturn(Optional.of(notice));
        when(noticeRepository.deleteNoticeRow(notice.getId())).thenReturn(1);

        noticeService.deleteNotice(notice.getId(), ACTOR_EMAIL);

        org.mockito.InOrder order = inOrder(pollService, noticeRepository);
        order.verify(pollService).deletePollOfNotice(notice.getId());
        order.verify(noticeRepository).deleteNoticeRow(notice.getId());
    }

    @Test
    void subRepDeletesNoticeOfOwnDegree() {
        Batch own = cohortBatch(computing, "AI", "B24");
        authorizeRep(Role.SUB_REP, own);
        Notice notice = batchNotice(NoticeAudience.DEGREE_BATCH, computing, own);
        when(noticeRepository.findById(notice.getId())).thenReturn(Optional.of(notice));
        when(noticeRepository.deleteNoticeRow(notice.getId())).thenReturn(1);

        noticeService.deleteNotice(notice.getId(), ACTOR_EMAIL);

        verify(pollService).deletePollOfNotice(notice.getId());
        verify(noticeRepository).deleteNoticeRow(notice.getId());
    }

    @Test
    void subRepDeletesWholeBatchNotice() {
        Batch own = cohortBatch(computing, "AI", "B24");
        authorizeRep(Role.SUB_REP, own);
        Notice notice = batchNotice(NoticeAudience.BATCH, computing, own);
        when(noticeRepository.findById(notice.getId())).thenReturn(Optional.of(notice));
        when(noticeRepository.deleteNoticeRow(notice.getId())).thenReturn(1);

        noticeService.deleteNotice(notice.getId(), ACTOR_EMAIL);

        verify(pollService).deletePollOfNotice(notice.getId());
        verify(noticeRepository).deleteNoticeRow(notice.getId());
    }

    @Test
    void subRepCannotSeeSiblingDegreeNoticeSoDeleteLooksLikeNotFound() {
        authorizeRep(Role.SUB_REP, cohortBatch(computing, "AI", "B24"));
        Notice notice = batchNotice(NoticeAudience.DEGREE_BATCH, computing, cohortBatch(computing, "IT", "B24"));
        when(noticeRepository.findById(notice.getId())).thenReturn(Optional.of(notice));

        assertThrows(ResourceNotFoundException.class, () -> noticeService.deleteNotice(notice.getId(), ACTOR_EMAIL));
        verifyNoInteractions(pollService);
        verify(noticeRepository, never()).deleteNoticeRow(any());
    }

    @Test
    void repCannotDeleteNoticesOfAnotherCohortOrFaculty() {
        authorizeRep(Role.MAIN_REP, cohortBatch(computing, "AI", "B24"));
        Notice otherCohort = batchNotice(NoticeAudience.BATCH, computing, cohortBatch(computing, "AI", "B25"));
        Notice otherFaculty = batchNotice(NoticeAudience.BATCH, science, cohortBatch(science, "AI", "B24"));
        when(noticeRepository.findById(otherCohort.getId())).thenReturn(Optional.of(otherCohort));
        when(noticeRepository.findById(otherFaculty.getId())).thenReturn(Optional.of(otherFaculty));

        assertThrows(ResourceNotFoundException.class, () -> noticeService.deleteNotice(otherCohort.getId(), ACTOR_EMAIL));
        assertThrows(ResourceNotFoundException.class, () -> noticeService.deleteNotice(otherFaculty.getId(), ACTOR_EMAIL));
        verifyNoInteractions(pollService);
        verify(noticeRepository, never()).deleteNoticeRow(any());
    }

    @ParameterizedTest
    @EnumSource(value = NoticeAudience.class, names = {"GENERAL", "FACULTY"})
    void repCanSeeButCannotDeleteAdminNotices(NoticeAudience audience) {
        authorizeRep(Role.MAIN_REP, cohortBatch(computing, "AI", "B24"));
        Notice notice = new Notice();
        notice.setId(UUID.randomUUID());
        notice.setAudience(audience);
        notice.setFaculty(audience == NoticeAudience.FACULTY ? computing : null);
        when(noticeRepository.findById(notice.getId())).thenReturn(Optional.of(notice));

        assertThrows(AccessDeniedException.class, () -> noticeService.deleteNotice(notice.getId(), ACTOR_EMAIL));
        verifyNoInteractions(pollService);
        verify(noticeRepository, never()).deleteNoticeRow(any());
    }

    @ParameterizedTest
    @EnumSource(value = Role.class, names = {"SYSTEM_ADMIN", "FACULTY_ADMIN", "STUDENT"})
    void nonRepsCannotDeleteNotices(Role role) {
        authorize(role, computing);

        assertThrows(AccessDeniedException.class, () -> noticeService.deleteNotice(UUID.randomUUID(), ACTOR_EMAIL));
        verifyNoInteractions(noticeRepository, pollService);
    }

    @Test
    void deletingAMissingNoticeIsNotFound() {
        authorizeRep(Role.MAIN_REP, cohortBatch(computing, "AI", "B24"));
        UUID missing = UUID.randomUUID();
        when(noticeRepository.findById(missing)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> noticeService.deleteNotice(missing, ACTOR_EMAIL));
        verifyNoInteractions(pollService);
    }

    @Test
    void ifTheNoticeRowIsAlreadyGoneTheAnswerIsNotFound() {
        Batch own = cohortBatch(computing, "AI", "B24");
        authorizeRep(Role.SUB_REP, own);
        Notice notice = batchNotice(NoticeAudience.BATCH, computing, own);
        when(noticeRepository.findById(notice.getId())).thenReturn(Optional.of(notice));
        when(noticeRepository.deleteNoticeRow(notice.getId())).thenReturn(0);

        assertThrows(ResourceNotFoundException.class, () -> noticeService.deleteNotice(notice.getId(), ACTOR_EMAIL));
    }

    private Notice batchNotice(NoticeAudience audience, Faculty faculty, Batch batch) {
        Notice notice = new Notice();
        notice.setId(UUID.randomUUID());
        notice.setAudience(audience);
        notice.setFaculty(faculty);
        if (audience == NoticeAudience.BATCH) {
            notice.setBatchNumber(batch.getBatchNumber());
        } else {
            notice.setDegree(batch.getDegree());
            notice.setBatch(batch);
        }
        return notice;
    }

    private Batch cohortBatch(Faculty faculty, String degreeName, String batchNumber) {
        Degree degree = new Degree(UUID.randomUUID(), degreeName, faculty);
        return new Batch(UUID.randomUUID(), "Batch " + degreeName, "2024", batchNumber, degree);
    }

    private User authorizeRep(Role role, Batch batch) {
        User actor = authorize(role, batch.getDegree().getFaculty());
        actor.setBatch(batch);
        actor.setDegree(batch.getDegree());
        return actor;
    }

    private User authorize(Role role, Faculty faculty) {
        User actor = new User();
        actor.setId(UUID.randomUUID());
        actor.setEmail(ACTOR_EMAIL);
        actor.setFirstName("Test");
        actor.setLastName("Actor");
        actor.setRole(role);
        actor.setFaculty(faculty);
        when(userRepository.findWithOrganizationByEmailIgnoreCase(ACTOR_EMAIL))
                .thenReturn(Optional.of(actor));
        return actor;
    }

    // ---- degree options for DEGREE_BATCH (reps only) ----

    private User degreeOptionsActor(Role role, Batch batch) {
        User user = new User();
        user.setRole(role);
        user.setFaculty(computing);
        user.setBatch(batch);
        when(userRepository.findWithOrganizationByEmailIgnoreCase(ACTOR_EMAIL)).thenReturn(Optional.of(user));
        return user;
    }

    private Batch cohortBatch(Degree degree, String batchNumber) {
        return new Batch(UUID.randomUUID(), "Batch", "2024", batchNumber, degree);
    }

        @Test
    void mainRepSeesEveryDegreeOfTheirOwnCohortSortedByName() {
        Degree it = new Degree(UUID.randomUUID(), "IT", computing);
        Degree ai = new Degree(UUID.randomUUID(), "AI", computing);
        Degree itm = new Degree(UUID.randomUUID(), "ITM", computing);
        degreeOptionsActor(Role.MAIN_REP, cohortBatch(it, "B24"));
        when(batchRepository.findByDegree_Faculty_IdAndBatchNumber(computing.getId(), "B24"))
                .thenReturn(List.of(cohortBatch(itm, "B24"), cohortBatch(it, "B24"), cohortBatch(ai, "B24")));

        List<DegreeOptionDto> options = noticeService.getDegreeOptions(ACTOR_EMAIL);

        assertEquals(List.of("AI", "IT", "ITM"), options.stream().map(DegreeOptionDto::name).toList());
        assertEquals(List.of(ai.getId(), it.getId(), itm.getId()),
                options.stream().map(DegreeOptionDto::id).toList());
        verify(batchRepository).findByDegree_Faculty_IdAndBatchNumber(computing.getId(), "B24");
    }

    @Test
    void subRepSeesOnlyTheirOwnDegree() {
        Degree it = new Degree(UUID.randomUUID(), "IT", computing);
        Degree ai = new Degree(UUID.randomUUID(), "AI", computing);
        Degree itm = new Degree(UUID.randomUUID(), "ITM", computing);
        degreeOptionsActor(Role.SUB_REP, cohortBatch(it, "B24"));
        when(batchRepository.findByDegree_Faculty_IdAndBatchNumber(computing.getId(), "B24"))
                .thenReturn(List.of(cohortBatch(itm, "B24"), cohortBatch(it, "B24"), cohortBatch(ai, "B24")));

        List<DegreeOptionDto> options = noticeService.getDegreeOptions(ACTOR_EMAIL);

        assertEquals(List.of("IT"), options.stream().map(DegreeOptionDto::name).toList());
        assertEquals(List.of(it.getId()), options.stream().map(DegreeOptionDto::id).toList());
    }

    @Test
    void aDegreeWithTwoBatchRowsForTheCohortIsNotOffered() {
        Degree it = new Degree(UUID.randomUUID(), "IT", computing);
        Degree ai = new Degree(UUID.randomUUID(), "AI", computing);
        degreeOptionsActor(Role.MAIN_REP, cohortBatch(it, "B24"));
        when(batchRepository.findByDegree_Faculty_IdAndBatchNumber(computing.getId(), "B24"))
                .thenReturn(List.of(cohortBatch(it, "B24"), cohortBatch(it, "B24"), cohortBatch(ai, "B24")));

        List<DegreeOptionDto> options = noticeService.getDegreeOptions(ACTOR_EMAIL);

        assertEquals(List.of("AI"), options.stream().map(DegreeOptionDto::name).toList());
    }

    @ParameterizedTest
    @EnumSource(value = Role.class, names = {"STUDENT", "FACULTY_ADMIN", "SYSTEM_ADMIN"})
    void nonRepsCannotListDegreeOptions(Role role) {
        Degree it = new Degree(UUID.randomUUID(), "IT", computing);
        degreeOptionsActor(role, cohortBatch(it, "B24"));

        assertThrows(AccessDeniedException.class, () -> noticeService.getDegreeOptions(ACTOR_EMAIL));
        verifyNoInteractions(batchRepository);
    }

    @Test
    void repWithoutABatchCannotListDegreeOptions() {
        degreeOptionsActor(Role.MAIN_REP, null);

        assertThrows(AccessDeniedException.class, () -> noticeService.getDegreeOptions(ACTOR_EMAIL));
        verifyNoInteractions(batchRepository);
    }

    @Test
    void repWhoseBatchHasNoBatchNumberCannotListDegreeOptions() {
        Degree it = new Degree(UUID.randomUUID(), "IT", computing);
        degreeOptionsActor(Role.SUB_REP, cohortBatch(it, null));

        assertThrows(AccessDeniedException.class, () -> noticeService.getDegreeOptions(ACTOR_EMAIL));
        verifyNoInteractions(batchRepository);
    }
        // ---- faculty and batch assignment must agree ----

    @ParameterizedTest
    @org.junit.jupiter.params.provider.CsvSource({
            "MAIN_REP, MISSING_FACULTY", "MAIN_REP, CONFLICTING_FACULTY", "MAIN_REP, MISSING_BATCH",
            "SUB_REP, MISSING_FACULTY", "SUB_REP, CONFLICTING_FACULTY", "SUB_REP, MISSING_BATCH"})
    void repWithBrokenAssignmentCannotPublishOrListDegrees(Role role, String problem) {
        Faculty accountFaculty = switch (problem) {
            case "MISSING_FACULTY" -> null;
            case "CONFLICTING_FACULTY" -> science;
            default -> computing;
        };
        User actor = authorize(role, accountFaculty);
        actor.setBatch(problem.equals("MISSING_BATCH") ? null : cohortBatch(computing, "AI", "B24"));

        assertThrows(AccessDeniedException.class, () -> noticeService.publishNotice(
                new NoticeRequestDto("T", "C", NoticeCategory.ACADEMIC,
                        NoticeAudience.BATCH, null), ACTOR_EMAIL));
        assertThrows(AccessDeniedException.class, () -> noticeService.publishNotice(
                new NoticeRequestDto("T", "C", NoticeCategory.ACADEMIC,
                        NoticeAudience.DEGREE_BATCH, null, UUID.randomUUID()), ACTOR_EMAIL));
        assertThrows(AccessDeniedException.class, () -> noticeService.getDegreeOptions(ACTOR_EMAIL));

        verifyNoInteractions(noticeRepository, degreeRepository, batchRepository, pollService);
    }

    @Test
    void conflictingAssignmentReadsOnlyGeneralAndAccountFacultyNotices() {
        User actor = authorize(Role.MAIN_REP, science);
        actor.setBatch(cohortBatch(computing, "AI", "B24"));
        when(noticeRepository.findByFacultyIsNullOrFaculty_IdOrderByCreatedAtDesc(science.getId()))
                .thenReturn(List.of());

        noticeService.getNotices(null, ACTOR_EMAIL);

        verify(noticeRepository).findByFacultyIsNullOrFaculty_IdOrderByCreatedAtDesc(science.getId());
        verifyNoMoreInteractions(noticeRepository);
    }
}
