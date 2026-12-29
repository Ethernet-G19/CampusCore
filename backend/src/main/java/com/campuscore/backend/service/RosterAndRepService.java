package com.campuscore.backend.service;

import com.campuscore.backend.dto.ActivationStatus;
import com.campuscore.backend.dto.RosterMemberDto;
import com.campuscore.backend.dto.RosterPageResponseDto;
import com.campuscore.backend.dto.SubRepStatusResponseDto;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.MagicLinkToken;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.exception.InvalidOperationException;
import com.campuscore.backend.exception.RosterValidationException;
import com.campuscore.backend.exception.ResourceNotFoundException;
import com.campuscore.backend.repository.BatchRepository;
import com.campuscore.backend.repository.DegreeRepository;
import com.campuscore.backend.repository.FacultyRepository;
import com.campuscore.backend.repository.MagicLinkTokenRepository;
import com.campuscore.backend.repository.UserRepository;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.Comparator;

@Service
@Transactional
public class RosterAndRepService {

    private static final Set<Role> ROSTER_ROLES = EnumSet.of(Role.STUDENT, Role.SUB_REP, Role.MAIN_REP);
    private static final int MAX_ROSTER_SEARCH_LENGTH = 200;

    private final UserRepository userRepository;
    private final MagicLinkTokenRepository magicLinkTokenRepository;
    private final FacultyRepository facultyRepository;
    private final DegreeRepository degreeRepository;
    private final BatchRepository batchRepository;

    public RosterAndRepService(UserRepository userRepository,
                               MagicLinkTokenRepository magicLinkTokenRepository,
                               FacultyRepository facultyRepository,
                               DegreeRepository degreeRepository,
                               BatchRepository batchRepository) {
        this.userRepository = userRepository;
        this.magicLinkTokenRepository = magicLinkTokenRepository;
        this.facultyRepository = facultyRepository;
        this.degreeRepository = degreeRepository;
        this.batchRepository = batchRepository;
    }

    @Transactional(readOnly = true)
    public List<RosterMemberDto> getRoster(UUID facultyId,
                                           UUID degreeId,
                                           UUID batchId,
                                           ActivationStatus statusFilter,
                                           Role roleFilter,
                                           String actorEmail) {
        RosterPageResponseDto page = getRoster(facultyId, degreeId, batchId, statusFilter,
                roleFilter, null, 0, 100, actorEmail);
        return page.items();
    }

    @Transactional(readOnly = true)
    public RosterPageResponseDto getRoster(UUID facultyId,
                                           UUID degreeId,
                                           UUID batchId,
                                           ActivationStatus statusFilter,
                                           Role roleFilter,
                                           String search,
                                           int page,
                                           int size,
                                           String actorEmail) {
        if (page < 0) {
            throw new RosterValidationException("Page must be non-negative.");
        }
        if (size < 1 || size > 100) {
            throw new RosterValidationException("Size must be between 1 and 100.");
        }
        if (search != null && search.trim().length() > MAX_ROSTER_SEARCH_LENGTH) {
            throw new RosterValidationException("Search must not exceed 200 characters.");
        }
        User actor = loadActor(actorEmail);
        requireManagerRole(actor);

        if (roleFilter != null && !ROSTER_ROLES.contains(roleFilter)) {
            throw new AccessDeniedException("Roster queries support STUDENT, SUB_REP, and MAIN_REP roles only.");
        }

        Faculty requestedFaculty = facultyId != null ? findFaculty(facultyId) : null;
        Degree requestedDegree = degreeId != null ? findDegree(degreeId) : null;
        Batch requestedBatch = batchId != null ? findBatch(batchId) : null;
        validateHierarchyConsistency(requestedFaculty, requestedDegree, requestedBatch);

        ScopedFilter scope = resolveActorScope(actor, requestedFaculty, requestedDegree, requestedBatch);
        Set<Role> targetRoles = roleFilter != null ? EnumSet.of(roleFilter) : ROSTER_ROLES;

        List<User> users = fetchScopedUsers(scope, targetRoles);
        List<MagicLinkToken> pendingTokens = fetchScopedPendingTokens(scope, Instant.now());

        List<RosterMemberDto> roster = new ArrayList<>();
        Set<String> seenEmails = new HashSet<>();

        for (User user : users) {
            String normalizedEmail = normalizeEmail(user.getEmail());
            seenEmails.add(normalizedEmail);
            ActivationStatus activationStatus = user.isActivated() ? ActivationStatus.ACTIVE : ActivationStatus.PENDING;
            if (statusFilter == null || statusFilter == activationStatus) {
                roster.add(toRosterMember(user, activationStatus));
            }
        }

        if (statusFilter == null || statusFilter == ActivationStatus.PENDING) {
            for (MagicLinkToken token : pendingTokens) {
                if (!targetRoles.contains(token.getAssignedRole())) {
                    continue;
                }
                String normalizedEmail = normalizeEmail(token.getEmail());
                if (!seenEmails.add(normalizedEmail)) {
                    continue;
                }
                roster.add(toPendingRosterMember(token));
            }
        }

        String normalizedSearch = search == null ? "" : search.trim().toLowerCase(Locale.ROOT);
        if (!normalizedSearch.isEmpty()) {
            roster.removeIf(member ->
                    !matchesSearch(member, normalizedSearch));
        }

        roster.sort(Comparator
                .comparing(RosterAndRepService::latestRosterInstant,
                        Comparator.nullsLast(Comparator.reverseOrder()))
                .thenComparing(member -> normalizeEmail(member.email()))
                .thenComparing(member -> member.userId() == null ? "" : member.userId().toString()));

        long total = roster.size();
        int totalPages = (int) ((total + size - 1L) / size);
        long start = (long) page * size;
        int from = (int) Math.min(start, roster.size());
        int to = Math.min(from + size, roster.size());
        List<RosterMemberDto> items = List.copyOf(roster.subList(from, to));
        return new RosterPageResponseDto(items, page, size, total, totalPages,
                to < total, page > 0);
    }

    public SubRepStatusResponseDto promoteToSubRep(UUID targetUserId, String actorEmail) {
        User actor = loadActor(actorEmail);
        requireManagerRole(actor);

        User target = findTargetUser(targetUserId);
        validateTargetModificationScope(actor, target);

        if (target.getRole() == Role.SUB_REP) {
            throw new InvalidOperationException("User is already assigned the SUB_REP role.");
        }
        if (target.getRole() != Role.STUDENT) {
            throw new AccessDeniedException("Only users with the STUDENT role can be promoted to SUB_REP.");
        }
        if (!target.isActivated()) {
            throw new InvalidOperationException("Pending or inactive student accounts cannot be promoted to SUB_REP.");
        }

        target.setRole(Role.SUB_REP);
        User saved = userRepository.save(target);
        return toSubRepResponse(saved != null ? saved : target);
    }

    public SubRepStatusResponseDto demoteFromSubRep(UUID targetUserId, String actorEmail) {
        User actor = loadActor(actorEmail);
        requireManagerRole(actor);

        User target = findTargetUser(targetUserId);
        validateTargetModificationScope(actor, target);

        if (target.getRole() == Role.STUDENT) {
            throw new InvalidOperationException("User already holds the STUDENT role.");
        }
        if (target.getRole() != Role.SUB_REP) {
            throw new AccessDeniedException("Only users with the SUB_REP role can be demoted to STUDENT.");
        }
        if (!target.isActivated()) {
            throw new InvalidOperationException("Pending or inactive accounts cannot be demoted.");
        }

        target.setRole(Role.STUDENT);
        User saved = userRepository.save(target);
        return toSubRepResponse(saved != null ? saved : target);
    }

    private void validateHierarchyConsistency(Faculty faculty, Degree degree, Batch batch) {
        if (faculty != null && degree != null && !faculty.getId().equals(degree.getFaculty().getId())) {
            throw new AccessDeniedException("The selected degree does not belong to the selected faculty.");
        }
        if (degree != null && batch != null && !degree.getId().equals(batch.getDegree().getId())) {
            throw new AccessDeniedException("The selected batch does not belong to the selected degree.");
        }
        if (faculty != null && batch != null
                && !faculty.getId().equals(batch.getDegree().getFaculty().getId())) {
            throw new AccessDeniedException("The selected batch does not belong to the selected faculty.");
        }
    }

    private ScopedFilter resolveActorScope(User actor, Faculty requestedFaculty, Degree requestedDegree, Batch requestedBatch) {
        if (actor.getRole() == Role.SYSTEM_ADMIN) {
            return new ScopedFilter(
                    requestedFaculty != null ? requestedFaculty.getId() : null,
                    requestedDegree != null ? requestedDegree.getId() : null,
                    requestedBatch != null ? requestedBatch.getId() : null
            );
        }

        Faculty actorFaculty = actor.getFaculty();
        if (actorFaculty == null) {
            throw new AccessDeniedException("Your account is not assigned to a faculty.");
        }
        if (requestedFaculty != null && !actorFaculty.getId().equals(requestedFaculty.getId())) {
            throw new AccessDeniedException("You cannot view roster records outside your faculty.");
        }
        if (requestedDegree != null && !actorFaculty.getId().equals(requestedDegree.getFaculty().getId())) {
            throw new AccessDeniedException("You cannot view roster records outside your faculty.");
        }
        if (requestedBatch != null && !actorFaculty.getId().equals(requestedBatch.getDegree().getFaculty().getId())) {
            throw new AccessDeniedException("You cannot view roster records outside your faculty.");
        }

        if (actor.getRole() == Role.FACULTY_ADMIN) {
            return new ScopedFilter(
                    actorFaculty.getId(),
                    requestedDegree != null ? requestedDegree.getId() : null,
                    requestedBatch != null ? requestedBatch.getId() : null
            );
        }

        Batch actorBatch = actor.getBatch();
        if (actorBatch == null) {
            throw new AccessDeniedException("Your account is not assigned to a batch.");
        }
        if (requestedBatch != null && !actorBatch.getId().equals(requestedBatch.getId())) {
            throw new AccessDeniedException("Main Reps can view roster records only for their assigned batch.");
        }
        if (requestedDegree != null && (actorBatch.getDegree() == null
                || !requestedDegree.getId().equals(actorBatch.getDegree().getId()))) {
            throw new AccessDeniedException("Main Reps can view roster records only for their assigned batch.");
        }

        return new ScopedFilter(actorFaculty.getId(), null, actorBatch.getId());
    }

    private List<User> fetchScopedUsers(ScopedFilter scope, Set<Role> roles) {
        if (scope.batchId() != null) {
            return userRepository.findWithOrganizationByBatch_IdAndRoleInOrderByCreatedAtDesc(scope.batchId(), roles);
        }
        if (scope.degreeId() != null) {
            return userRepository.findRosterByDegreeIdAndRoles(scope.degreeId(), roles);
        }
        if (scope.facultyId() != null) {
            return userRepository.findWithOrganizationByFaculty_IdAndRoleInOrderByCreatedAtDesc(scope.facultyId(), roles);
        }
        return userRepository.findWithOrganizationByRoleInOrderByCreatedAtDesc(roles);
    }

    private List<MagicLinkToken> fetchScopedPendingTokens(ScopedFilter scope, Instant now) {
        if (scope.batchId() != null) {
            return magicLinkTokenRepository.findByBatch_IdAndIsUsedFalseAndExpiresAtAfterOrderByCreatedAtDesc(
                    scope.batchId(), now);
        }
        if (scope.degreeId() != null) {
            return magicLinkTokenRepository.findByBatch_Degree_IdAndIsUsedFalseAndExpiresAtAfterOrderByCreatedAtDesc(
                    scope.degreeId(), now);
        }
        if (scope.facultyId() != null) {
            return magicLinkTokenRepository.findByFaculty_IdAndIsUsedFalseAndExpiresAtAfterOrderByCreatedAtDesc(
                    scope.facultyId(), now);
        }
        return magicLinkTokenRepository.findByIsUsedFalseAndExpiresAtAfterOrderByCreatedAtDesc(now);
    }

    private void validateTargetModificationScope(User actor, User target) {
        if (actor.getId() != null && actor.getId().equals(target.getId())) {
            throw new AccessDeniedException("You cannot modify your own representative status.");
        }
        Batch targetBatch = target.getBatch();
        if (targetBatch == null || targetBatch.getDegree() == null || targetBatch.getDegree().getFaculty() == null) {
            throw new AccessDeniedException("Target user is not assigned to a valid faculty and batch.");
        }
        UUID targetFacultyId = targetBatch.getDegree().getFaculty().getId();

        if (actor.getRole() == Role.SYSTEM_ADMIN) {
            return;
        }
        if (actor.getFaculty() == null || !actor.getFaculty().getId().equals(targetFacultyId)) {
            throw new AccessDeniedException("You cannot modify users outside your faculty.");
        }
        if (actor.getRole() == Role.MAIN_REP) {
            if (actor.getBatch() == null || !actor.getBatch().getId().equals(targetBatch.getId())) {
                throw new AccessDeniedException("Main Reps can manage Sub Reps only within their assigned batch.");
            }
        }
    }

    private User loadActor(String email) {
        return userRepository.findWithOrganizationByEmailIgnoreCase(email)
                .orElseThrow(() -> new AccessDeniedException("Authenticated account was not found."));
    }

    private void requireManagerRole(User actor) {
        Role role = actor.getRole();
        if (role != Role.SYSTEM_ADMIN && role != Role.FACULTY_ADMIN && role != Role.MAIN_REP) {
            throw new AccessDeniedException("Your role is not authorized to manage batch rosters or Sub Reps.");
        }
    }

    private User findTargetUser(UUID userId) {
        return userRepository.findWithOrganizationById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with ID: " + userId));
    }

    private Faculty findFaculty(UUID facultyId) {
        return facultyRepository.findById(facultyId)
                .orElseThrow(() -> new ResourceNotFoundException("Faculty not found with ID: " + facultyId));
    }

    private Degree findDegree(UUID degreeId) {
        return degreeRepository.findById(degreeId)
                .orElseThrow(() -> new ResourceNotFoundException("Degree not found with ID: " + degreeId));
    }

    private Batch findBatch(UUID batchId) {
        return batchRepository.findWithOrganizationById(batchId)
                .or(() -> batchRepository.findById(batchId))
                .orElseThrow(() -> new ResourceNotFoundException("Batch not found with ID: " + batchId));
    }

    private RosterMemberDto toRosterMember(User user, ActivationStatus status) {
        Batch batch = user.getBatch();
        Degree degree = user.getDegree() != null ? user.getDegree() : (batch != null ? batch.getDegree() : null);
        Faculty faculty = user.getFaculty() != null ? user.getFaculty() : (degree != null ? degree.getFaculty() : null);
        return new RosterMemberDto(
                user.getId(),
                user.getEmail(),
                user.getFirstName(),
                user.getLastName(),
                user.getRole(),
                status,
                faculty != null ? faculty.getId() : null,
                faculty != null ? faculty.getName() : null,
                degree != null ? degree.getId() : null,
                degree != null ? degree.getName() : null,
                batch != null ? batch.getId() : null,
                batch != null ? batch.getName() : null,
                batch != null ? batch.getYear() : null,
                user.getCreatedAt(),
                null
        );
    }

    private RosterMemberDto toPendingRosterMember(MagicLinkToken token) {
        Batch batch = token.getBatch();
        Degree degree = batch != null ? batch.getDegree() : null;
        Faculty faculty = token.getFaculty() != null ? token.getFaculty() : (degree != null ? degree.getFaculty() : null);
        return new RosterMemberDto(
                null,
                token.getEmail(),
                null,
                null,
                token.getAssignedRole(),
                ActivationStatus.PENDING,
                faculty != null ? faculty.getId() : null,
                faculty != null ? faculty.getName() : null,
                degree != null ? degree.getId() : null,
                degree != null ? degree.getName() : null,
                batch != null ? batch.getId() : null,
                batch != null ? batch.getName() : null,
                batch != null ? batch.getYear() : null,
                token.getCreatedAt(),
                token.getExpiresAt()
        );
    }

    private SubRepStatusResponseDto toSubRepResponse(User user) {
        Batch batch = user.getBatch();
        Degree degree = user.getDegree() != null ? user.getDegree() : (batch != null ? batch.getDegree() : null);
        Faculty faculty = user.getFaculty() != null ? user.getFaculty() : (degree != null ? degree.getFaculty() : null);
        return new SubRepStatusResponseDto(
                user.getId(),
                user.getEmail(),
                user.getFirstName(),
                user.getLastName(),
                user.getRole(),
                faculty != null ? faculty.getId() : null,
                faculty != null ? faculty.getName() : null,
                degree != null ? degree.getId() : null,
                degree != null ? degree.getName() : null,
                batch != null ? batch.getId() : null,
                batch != null ? batch.getName() : null
        );
    }

    private String normalizeEmail(String email) {
        return email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
    }

    private static Instant latestRosterInstant(RosterMemberDto member) {
        return member.invitedAt();
    }

    private boolean matchesSearch(RosterMemberDto member, String search) {
        return contains(member.email(), search)
                || contains(member.firstName(), search)
                || contains(member.lastName(), search)
                || contains(member.facultyName(), search)
                || contains(member.degreeName(), search)
                || contains(member.batchName(), search);
    }

    private boolean contains(String value, String search) {
        return value != null && value.toLowerCase(Locale.ROOT).contains(search);
    }

    private record ScopedFilter(UUID facultyId, UUID degreeId, UUID batchId) {
    }
}
