package com.campuscore.backend.service;

import com.campuscore.backend.dto.NoticeRequestDto;
import com.campuscore.backend.dto.NoticeResponseDto;
import com.campuscore.backend.dto.DegreeOptionDto;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.Notice;
import com.campuscore.backend.entity.Poll;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.NoticeAudience;
import com.campuscore.backend.enums.NoticeCategory;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.exception.NoticeValidationException;
import com.campuscore.backend.exception.ResourceNotFoundException;
import com.campuscore.backend.repository.BatchRepository;
import com.campuscore.backend.repository.DegreeRepository;
import com.campuscore.backend.repository.FacultyRepository;
import com.campuscore.backend.repository.NoticeRepository;
import com.campuscore.backend.repository.PollRepository;
import com.campuscore.backend.repository.UserRepository;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;


@Service
@Transactional
public class NoticeService {

    private final NoticeRepository noticeRepository;
    private final UserRepository userRepository;
    private final FacultyRepository facultyRepository;
    private final DegreeRepository degreeRepository;
    private final BatchRepository batchRepository;
    private final PollService pollService;
    private final PollRepository pollRepository;

    public NoticeService(NoticeRepository noticeRepository, UserRepository userRepository,
                         FacultyRepository facultyRepository, DegreeRepository degreeRepository,
                         BatchRepository batchRepository, PollService pollService,
                         PollRepository pollRepository) {
        this.noticeRepository = noticeRepository;
        this.userRepository = userRepository;
        this.facultyRepository = facultyRepository;
        this.degreeRepository = degreeRepository;
        this.batchRepository = batchRepository;
        this.pollService = pollService;
        this.pollRepository = pollRepository;
    }

    public NoticeResponseDto publishNotice(NoticeRequestDto request, String actorEmail) {
        User actor = loadActor(actorEmail);
        requirePublisher(actor, request.getAudience());

        Notice notice = new Notice();
        notice.setTitle(request.getTitle().trim());
        notice.setContent(request.getContent().trim());
        notice.setCategory(request.getCategory());
        notice.setAudience(request.getAudience());
        notice.setAuthor(actor);

        if (isBatchAudience(request.getAudience())) {
            applyBatchScope(notice, request, actor);
        } else {
            notice.setFaculty(resolveAndValidateAudience(request, actor));
        }

        Notice saved = noticeRepository.save(notice);
        NoticeResponseDto response = NoticeResponseDto.fromEntity(saved);
        if (request.getPoll() != null) {
            Poll poll = pollService.createPoll(saved, request.getPoll());
            if (poll != null) {
                response.setPoll(NoticeResponseDto.PollSummary.fromEntity(poll));
            }
        }
        return response;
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
            Batch batch = AccountScope.consistentBatch(actor);
            if (batch != null) {
                notices = category == null
        ? noticeRepository.findVisibleToBatchMember(
                facultyId, batch.getBatchNumber(), batch.getId(),
                actor.getRole() == Role.MAIN_REP)
        : noticeRepository.findVisibleToBatchMemberByCategory(
                category, facultyId, batch.getBatchNumber(), batch.getId(),
                actor.getRole() == Role.MAIN_REP);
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

        return withPolls(notices);
    }

    /** One query loads the polls of every notice in the feed, then each summary is attached. */
    private List<NoticeResponseDto> withPolls(List<Notice> notices) {
        List<NoticeResponseDto> result = notices.stream().map(NoticeResponseDto::fromEntity).toList();
        if (notices.isEmpty()) {
            return result;
        }
        Map<UUID, Poll> pollsByNotice = pollRepository.findByNoticeIdIn(
                notices.stream().map(Notice::getId).toList()).stream()
                .collect(Collectors.toMap(poll -> poll.getNotice().getId(), poll -> poll, (a, b) -> a));
        for (NoticeResponseDto dto : result) {
            Poll poll = pollsByNotice.get(dto.getId());
            if (poll != null) {
                dto.setPoll(NoticeResponseDto.PollSummary.fromEntity(poll));
            }
        }
        return result;
    }

    /**
     * Reps remove batch notices from the board, with the poll inside (options and votes too).
     * Who may delete follows who may see: a Sub Rep reaches the cohort notices and their own
     * degree's notices, a Main Rep reaches every degree of the cohort. A notice the rep cannot
     * see looks like a missing one (404). GENERAL and FACULTY notices belong to the admins (403).
     *
     * Policy (approved by Janitha): peer moderation. A rep may delete another rep's batch
     * notice and its poll, not only their own. Deletion is permanent, so the UI warns and
     * names the original author. Covered by author, peer and outsider tests.
     */
    public void deleteNotice(UUID noticeId, String actorEmail) {
        User actor = loadActor(actorEmail);
        if (actor.getRole() != Role.MAIN_REP && actor.getRole() != Role.SUB_REP) {
            throw new AccessDeniedException("Only Main Reps and Sub Reps can delete notices.");
        }
        Notice notice = noticeRepository.findById(noticeId)
                .orElseThrow(() -> new ResourceNotFoundException("Notice not found"));
        if (!NoticeVisibility.isVisibleTo(actor, notice)) {
            throw new ResourceNotFoundException("Notice not found");
        }
        if (!isBatchAudience(notice.getAudience())) {
            throw new AccessDeniedException("Reps can only delete batch notices.");
        }
        pollService.deletePollOfNotice(noticeId);
        if (noticeRepository.deleteNoticeRow(noticeId) == 0) {
            throw new ResourceNotFoundException("Notice not found");
        }
    }

    private User loadActor(String email) {
        return userRepository.findWithOrganizationByEmailIgnoreCase(email)
                .orElseThrow(() -> new AccessDeniedException("Authenticated account was not found."));
    }

    private boolean isBatchAudience(NoticeAudience audience) {
        return audience == NoticeAudience.BATCH || audience == NoticeAudience.DEGREE_BATCH;
    }

    private void requirePublisher(User actor, NoticeAudience audience) {
        if (isBatchAudience(audience)) {
            if (actor.getRole() != Role.MAIN_REP && actor.getRole() != Role.SUB_REP) {
                throw new AccessDeniedException("Only Main Reps and Sub Reps can publish batch notices.");
            }
            return;
        }
        if (actor.getRole() != Role.SYSTEM_ADMIN && actor.getRole() != Role.FACULTY_ADMIN) {
            throw new AccessDeniedException("Your role is read-only for notices.");
        }
    }

    /**
     * Batch scope is derived entirely from the rep's own account. The request may only
     * choose a degree (for DEGREE_BATCH); faculty and batch number are never taken from it.
     */
    private void applyBatchScope(Notice notice, NoticeRequestDto request, User actor) {
        if (request.getCategory() != NoticeCategory.ACADEMIC) {
            throw new NoticeValidationException("Batch notices must use the ACADEMIC category.");
        }
        if (request.getFacultyId() != null) {
            throw new NoticeValidationException(
                    "Batch notices must not specify a faculty; it is taken from your account.");
        }

        Batch ownBatch = AccountScope.consistentBatch(actor);
        if (ownBatch == null) {
            throw new AccessDeniedException("Your account is not assigned to a batch in your faculty.");
     }
        String batchNumber = ownBatch.getBatchNumber();
        if (batchNumber == null) {
            throw new AccessDeniedException(
                    "Your batch has no batch number yet. Ask an administrator to set it.");
        }
        Faculty faculty = ownBatch.getDegree().getFaculty();
        notice.setFaculty(faculty);

        if (request.getAudience() == NoticeAudience.BATCH) {
            if (request.getDegreeId() != null) {
                throw new NoticeValidationException("BATCH notices must not specify a degree.");
            }
            notice.setBatchNumber(batchNumber);
            return;
        }

        UUID degreeId = request.getDegreeId();
        if (degreeId == null) {
            throw new NoticeValidationException("DEGREE_BATCH notices require a degree ID.");
        }
        Degree degree = degreeRepository.findById(degreeId)
                .orElseThrow(() -> new ResourceNotFoundException("Degree not found with ID: " + degreeId));
        // A degree of another faculty looks exactly like a missing one (404, not 403).
        if (degree.getFaculty() == null || !degree.getFaculty().getId().equals(faculty.getId())) {
            throw new ResourceNotFoundException("Degree not found with ID: " + degreeId);
        }
        List<Batch> matches = batchRepository.findByDegreeIdAndBatchNumber(degree.getId(), batchNumber);
        if (matches.isEmpty()) {
            throw new NoticeValidationException("Your cohort has no batch in this degree.");
        }
        if (matches.size() > 1) {
            throw new NoticeValidationException(
                    "More than one batch in this degree has your batch number; ask an administrator to fix it.");
        }
                if (actor.getRole() == Role.SUB_REP && !degree.getId().equals(ownBatch.getDegree().getId())) {
            throw new AccessDeniedException("Sub Reps can only publish to their own degree.");
        }
        notice.setDegree(degree);
        notice.setBatch(matches.get(0));
    }

    private Faculty resolveAndValidateAudience(NoticeRequestDto request, User actor) {
        if (request.getDegreeId() != null) {
            throw new NoticeValidationException("A degree ID is only allowed for DEGREE_BATCH notices.");
        }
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
    /** Degrees a rep may target: only degrees of their own faculty that have exactly one batch row with their batch number. */
@Transactional(readOnly = true)
public List<DegreeOptionDto> getDegreeOptions(String actorEmail) {
    User actor = loadActor(actorEmail);
    requirePublisher(actor, NoticeAudience.DEGREE_BATCH);
    Batch ownBatch = AccountScope.consistentBatch(actor);
    if (ownBatch == null) {
        throw new AccessDeniedException("Your account is not assigned to a batch in your faculty.");
   }
    String batchNumber = ownBatch.getBatchNumber();
    if (batchNumber == null) {
        throw new AccessDeniedException("Your batch has no batch number yet. Ask an administrator to set it.");
    }
    UUID facultyId = ownBatch.getDegree().getFaculty().getId();
    Map<UUID, List<Batch>> byDegree = batchRepository
            .findByDegree_Faculty_IdAndBatchNumber(facultyId, batchNumber).stream()
            .collect(Collectors.groupingBy(batch -> batch.getDegree().getId()));
    return byDegree.values().stream()
            .filter(rows -> rows.size() == 1) // two rows would make publishing fail, so don't offer it
                        .filter(rows -> actor.getRole() != Role.SUB_REP
                    || rows.get(0).getDegree().getId().equals(ownBatch.getDegree().getId()))
            .map(rows -> rows.get(0).getDegree())
            .sorted(Comparator.comparing(Degree::getName, String.CASE_INSENSITIVE_ORDER))
            .map(degree -> new DegreeOptionDto(degree.getId(), degree.getName()))
            .toList();
}
}