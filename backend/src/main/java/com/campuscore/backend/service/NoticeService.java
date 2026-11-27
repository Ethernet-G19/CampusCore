package com.campuscore.backend.service;

import com.campuscore.backend.dto.NoticeRequestDto;
import com.campuscore.backend.dto.NoticeResponseDto;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.Notice;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.enums.NoticeAudience;
import com.campuscore.backend.enums.NoticeCategory;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.exception.NoticeValidationException;
import com.campuscore.backend.exception.ResourceNotFoundException;
import com.campuscore.backend.repository.FacultyRepository;
import com.campuscore.backend.repository.NoticeRepository;
import com.campuscore.backend.repository.UserRepository;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
@Transactional
public class NoticeService {

    private final NoticeRepository noticeRepository;
    private final UserRepository userRepository;
    private final FacultyRepository facultyRepository;

    public NoticeService(NoticeRepository noticeRepository, UserRepository userRepository,
                         FacultyRepository facultyRepository) {
        this.noticeRepository = noticeRepository;
        this.userRepository = userRepository;
        this.facultyRepository = facultyRepository;
    }

    public NoticeResponseDto publishNotice(NoticeRequestDto request, String actorEmail) {
        User actor = loadActor(actorEmail);
        requirePublisher(actor);
        Faculty faculty = resolveAndValidateAudience(request, actor);

        Notice notice = new Notice();
        notice.setTitle(request.getTitle().trim());
        notice.setContent(request.getContent().trim());
        notice.setCategory(request.getCategory());
        notice.setAudience(request.getAudience());
        notice.setAuthor(actor);
        notice.setFaculty(faculty);

        return NoticeResponseDto.fromEntity(noticeRepository.save(notice));
    }

        @Transactional(readOnly = true)
    public List<NoticeResponseDto> getNotices(NoticeCategory category, String actorEmail) {
        User actor = loadActor(actorEmail);
        List<Notice> notices;

        if (actor.getRole() == Role.SYSTEM_ADMIN) {
            notices = category == null
                    ? noticeRepository.findAllByOrderByCreatedAtDesc()
                    : noticeRepository.findByCategoryOrderByCreatedAtDesc(category);
        } else {
            UUID facultyId = actor.getFaculty() != null ? actor.getFaculty().getId() : null;
            Batch batch = actor.getBatch();
            if (batch != null) {
                notices = category == null
                        ? noticeRepository.findVisibleToBatchMember(
                                facultyId, batch.getBatchNumber(), batch.getId())
                        : noticeRepository.findVisibleToBatchMemberByCategory(
                                category, facultyId, batch.getBatchNumber(), batch.getId());
            } else if (facultyId == null) {
                notices = category == null
                        ? noticeRepository.findByFacultyIsNullOrFaculty_IdOrderByCreatedAtDesc(null)
                        : noticeRepository.findByCategoryAndFacultyIsNullOrCategoryAndFaculty_IdOrderByCreatedAtDesc(
                                category, category, null);
            } else {
                notices = category == null
                        ? noticeRepository.findByFacultyIsNullOrFaculty_IdOrderByCreatedAtDesc(facultyId)
                        : noticeRepository.findByCategoryAndFacultyIsNullOrCategoryAndFaculty_IdOrderByCreatedAtDesc(
                                category, category, facultyId);
            }
        }

        return notices.stream().map(NoticeResponseDto::fromEntity).toList();
    }

    private User loadActor(String email) {
        return userRepository.findWithOrganizationByEmailIgnoreCase(email)
                .orElseThrow(() -> new AccessDeniedException("Authenticated account was not found."));
    }

    private void requirePublisher(User actor) {
        if (actor.getRole() != Role.SYSTEM_ADMIN && actor.getRole() != Role.FACULTY_ADMIN) {
            throw new AccessDeniedException("Your role is read-only for notices.");
        }
    }

    private Faculty resolveAndValidateAudience(NoticeRequestDto request, User actor) {
        if (request.getAudience() == NoticeAudience.GENERAL) {
            if (request.getFacultyId() != null) {
                throw new NoticeValidationException("GENERAL notices must not specify a faculty.");
            }
            if (actor.getRole() != Role.SYSTEM_ADMIN) {
                throw new AccessDeniedException("Only System Admins can publish GENERAL notices.");
            }
            return null;
        }

        if (request.getFacultyId() == null) {
            throw new NoticeValidationException("FACULTY notices require a faculty ID.");
        }

        Faculty targetFaculty = facultyRepository.findById(request.getFacultyId())
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Faculty not found with ID: " + request.getFacultyId()));

        if (actor.getRole() == Role.FACULTY_ADMIN) {
            if (actor.getFaculty() == null) {
                throw new AccessDeniedException("Your account is not assigned to a faculty.");
            }
            if (!actor.getFaculty().getId().equals(targetFaculty.getId())) {
                throw new AccessDeniedException("You cannot publish notices outside your faculty.");
            }
        }
        return targetFaculty;
    }
}
