package com.campuscore.backend.service;

import com.campuscore.backend.dto.NoticeRequestDto;
import com.campuscore.backend.dto.NoticeResponseDto;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.Notice;
import com.campuscore.backend.entity.User;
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
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class NoticeServiceTest {

    private static final String ACTOR_EMAIL = "actor@campus.edu";

    @Mock private NoticeRepository noticeRepository;
    @Mock private UserRepository userRepository;
    @Mock private FacultyRepository facultyRepository;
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
}
