package com.campuscore.backend.service;

import com.campuscore.backend.dto.CalendarContextDto;
import com.campuscore.backend.dto.CalendarEventRequestDto;
import com.campuscore.backend.dto.CalendarEventResponseDto;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.CalendarEvent;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.EventScope;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.exception.CalendarValidationException;
import com.campuscore.backend.exception.ResourceNotFoundException;
import com.campuscore.backend.repository.BatchRepository;
import com.campuscore.backend.repository.CalendarEventRepository;
import com.campuscore.backend.repository.DegreeRepository;
import com.campuscore.backend.repository.FacultyRepository;
import com.campuscore.backend.repository.UserRepository;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.UUID;

@Service
@Transactional
public class CalendarService {

    private static final String DEFAULT_ZONE = "Asia/Colombo";

    private final CalendarEventRepository calendarEventRepository;
    private final UserRepository userRepository;
    private final FacultyRepository facultyRepository;
    private final DegreeRepository degreeRepository;
    private final BatchRepository batchRepository;

    public CalendarService(
            CalendarEventRepository calendarEventRepository,
            UserRepository userRepository,
            FacultyRepository facultyRepository,
            DegreeRepository degreeRepository,
            BatchRepository batchRepository
    ) {
        this.calendarEventRepository = calendarEventRepository;
        this.userRepository = userRepository;
        this.facultyRepository = facultyRepository;
        this.degreeRepository = degreeRepository;
        this.batchRepository = batchRepository;
    }

    @Transactional(readOnly = true)
    public List<CalendarEventResponseDto> getEvents(Instant from, Instant to, String actorEmail) {
        validateTimeRange(from, to);
        User actor = loadActor(actorEmail);

        List<CalendarEvent> events;
        if (actor.getRole() == Role.SYSTEM_ADMIN) {
            events = calendarEventRepository.findOverlappingEventsForAdmin(from, to);
        } else {
            UUID facultyId = actor.getFaculty() != null ? actor.getFaculty().getId() : null;
            UUID degreeId = actor.getDegree() != null ? actor.getDegree().getId() : null;
            UUID batchId = actor.getBatch() != null ? actor.getBatch().getId() : null;
            events = calendarEventRepository.findScopedEventsInRange(from, to, facultyId, degreeId, batchId);
        }

        return events.stream()
                .map(event -> CalendarEventResponseDto.fromEntity(event, canModifyEvent(event, actor)))
                .toList();
    }

    @Transactional(readOnly = true)
    public CalendarContextDto getCalendarContext(String actorEmail) {
        User actor = loadActor(actorEmail);
        Role role = actor.getRole();
        boolean canCreate = role == Role.SYSTEM_ADMIN
                || role == Role.FACULTY_ADMIN
                || role == Role.MAIN_REP
                || role == Role.SUB_REP;

        List<EventScope> allowedScopes = switch (role) {
            case SYSTEM_ADMIN -> List.of(EventScope.GENERAL, EventScope.FACULTY, EventScope.DEGREE, EventScope.BATCH);
            case FACULTY_ADMIN -> List.of(EventScope.FACULTY, EventScope.DEGREE, EventScope.BATCH);
            case MAIN_REP, SUB_REP -> List.of(EventScope.DEGREE, EventScope.BATCH);
            case STUDENT -> List.of();
        };

        List<CalendarContextDto.OptionDto> faculties;
        List<CalendarContextDto.DegreeOptionDto> degrees;
        List<CalendarContextDto.BatchOptionDto> batches;

        if (role == Role.SYSTEM_ADMIN) {
            faculties = facultyRepository.findAll().stream()
                    .map(f -> new CalendarContextDto.OptionDto(f.getId(), f.getName()))
                    .toList();
            degrees = degreeRepository.findAll().stream()
                    .map(d -> new CalendarContextDto.DegreeOptionDto(d.getId(), d.getName(), d.getFaculty().getId()))
                    .toList();
            batches = batchRepository.findAll().stream()
                    .map(b -> new CalendarContextDto.BatchOptionDto(
                            b.getId(), b.getName(), b.getYear(), b.getDegree().getId(), b.getDegree().getFaculty().getId()))
                    .toList();
        } else if (role == Role.FACULTY_ADMIN && actor.getFaculty() != null) {
            Faculty f = actor.getFaculty();
            faculties = List.of(new CalendarContextDto.OptionDto(f.getId(), f.getName()));
            degrees = degreeRepository.findByFacultyId(f.getId()).stream()
                    .map(d -> new CalendarContextDto.DegreeOptionDto(d.getId(), d.getName(), f.getId()))
                    .toList();
            batches = batchRepository.findByDegree_Faculty_Id(f.getId()).stream()
                    .map(b -> new CalendarContextDto.BatchOptionDto(
                            b.getId(), b.getName(), b.getYear(), b.getDegree().getId(), f.getId()))
                    .toList();
        } else {
            faculties = actor.getFaculty() != null
                    ? List.of(new CalendarContextDto.OptionDto(actor.getFaculty().getId(), actor.getFaculty().getName()))
                    : List.of();
            degrees = actor.getDegree() != null && actor.getFaculty() != null
                    ? List.of(new CalendarContextDto.DegreeOptionDto(
                            actor.getDegree().getId(), actor.getDegree().getName(), actor.getFaculty().getId()))
                    : List.of();
            batches = actor.getBatch() != null && actor.getDegree() != null && actor.getFaculty() != null
                    ? List.of(new CalendarContextDto.BatchOptionDto(
                            actor.getBatch().getId(), actor.getBatch().getName(), actor.getBatch().getYear(),
                            actor.getDegree().getId(), actor.getFaculty().getId()))
                    : List.of();
        }

        return new CalendarContextDto(
                actor.getFirstName() + " " + actor.getLastName(),
                role,
                canCreate,
                allowedScopes,
                actor.getFaculty() != null ? actor.getFaculty().getId() : null,
                actor.getFaculty() != null ? actor.getFaculty().getName() : null,
                actor.getDegree() != null ? actor.getDegree().getId() : null,
                actor.getDegree() != null ? actor.getDegree().getName() : null,
                actor.getBatch() != null ? actor.getBatch().getId() : null,
                actor.getBatch() != null ? actor.getBatch().getName() : null,
                faculties,
                degrees,
                batches
        );
    }

    public CalendarEventResponseDto createEvent(CalendarEventRequestDto request, String actorEmail) {
        User actor = loadActor(actorEmail);
        requireEventCreatorRole(actor);
        String zone = validateAndNormalizeZone(request.getTimezone());
        Instant startTime = resolveEventInstant(request.getStartTime(), request.getLocalStartTime(), zone, "startTime");
        Instant endTime = resolveEventInstant(request.getEndTime(), request.getLocalEndTime(), zone, "endTime");
        validateTimeRange(startTime, endTime);

        ScopeTargets targets = resolveAndAuthorizeScope(request, actor);

        CalendarEvent event = new CalendarEvent();
        event.setTitle(request.getTitle().trim());
        event.setDescription(request.getDescription() != null ? request.getDescription().trim() : null);
        event.setEventType(request.getEventType());
        event.setScope(request.getScope());
        event.setFaculty(targets.faculty());
        event.setDegree(targets.degree());
        event.setBatch(targets.batch());
        event.setStartTime(startTime);
        event.setEndTime(endTime);
        event.setTimezone(zone);
        event.setCreatedBy(actor);

        return CalendarEventResponseDto.fromEntity(calendarEventRepository.save(event), true);
    }

    public CalendarEventResponseDto updateEvent(UUID eventId, CalendarEventRequestDto request, String actorEmail) {
        User actor = loadActor(actorEmail);
        CalendarEvent event = calendarEventRepository.findById(eventId)
                .orElseThrow(() -> new ResourceNotFoundException("Calendar event not found with ID: " + eventId));

        if (!canModifyEvent(event, actor)) {
            throw new AccessDeniedException("You do not have permission to update this calendar event.");
        }

        String zone = validateAndNormalizeZone(request.getTimezone());
        Instant startTime = resolveEventInstant(request.getStartTime(), request.getLocalStartTime(), zone, "startTime");
        Instant endTime = resolveEventInstant(request.getEndTime(), request.getLocalEndTime(), zone, "endTime");
        validateTimeRange(startTime, endTime);
        ScopeTargets targets = resolveAndAuthorizeScope(request, actor);

        event.setTitle(request.getTitle().trim());
        event.setDescription(request.getDescription() != null ? request.getDescription().trim() : null);
        event.setEventType(request.getEventType());
        event.setScope(request.getScope());
        event.setFaculty(targets.faculty());
        event.setDegree(targets.degree());
        event.setBatch(targets.batch());
        event.setStartTime(startTime);
        event.setEndTime(endTime);
        event.setTimezone(zone);

        return CalendarEventResponseDto.fromEntity(calendarEventRepository.save(event), true);
    }

    public void deleteEvent(UUID eventId, String actorEmail) {
        User actor = loadActor(actorEmail);
        CalendarEvent event = calendarEventRepository.findById(eventId)
                .orElseThrow(() -> new ResourceNotFoundException("Calendar event not found with ID: " + eventId));

        if (!canModifyEvent(event, actor)) {
            throw new AccessDeniedException("You do not have permission to delete this calendar event.");
        }

        calendarEventRepository.delete(event);
    }

    private User loadActor(String email) {
        return userRepository.findWithOrganizationByEmailIgnoreCase(email)
                .orElseThrow(() -> new AccessDeniedException("Authenticated account was not found."));
    }

    private void requireEventCreatorRole(User actor) {
        if (actor.getRole() != Role.SYSTEM_ADMIN
                && actor.getRole() != Role.FACULTY_ADMIN
                && actor.getRole() != Role.MAIN_REP
                && actor.getRole() != Role.SUB_REP) {
            throw new AccessDeniedException("Your role is not authorized to create calendar events.");
        }
    }

    private boolean canModifyEvent(CalendarEvent event, User actor) {
        if (actor.getRole() == Role.SYSTEM_ADMIN) {
            return true;
        }
        if (event.getScope() == EventScope.GENERAL) {
            return false;
        }
        if (actor.getRole() == Role.FACULTY_ADMIN) {
            return isSameFaculty(actor, event.getFaculty());
        }
        if (actor.getRole() == Role.MAIN_REP || actor.getRole() == Role.SUB_REP) {
            boolean isCreator = event.getCreatedBy() != null && event.getCreatedBy().getId().equals(actor.getId());
            return isCreator && isWithinRepCurrentScope(event, actor);
        }
        return false;
    }

    private boolean isWithinRepCurrentScope(CalendarEvent event, User actor) {
        if (event.getScope() == null) {
            return false;
        }
        return switch (event.getScope()) {
            case GENERAL, FACULTY -> false;
            case DEGREE -> isSameFaculty(actor, event.getFaculty()) && isSameDegree(actor, event.getDegree());
            case BATCH -> isSameFaculty(actor, event.getFaculty())
                    && isSameDegree(actor, event.getDegree())
                    && isSameBatch(actor, event.getBatch());
        };
    }

    private boolean isSameFaculty(User actor, Faculty faculty) {
        return actor.getFaculty() != null && faculty != null && actor.getFaculty().getId().equals(faculty.getId());
    }

    private boolean isSameDegree(User actor, Degree degree) {
        return actor.getDegree() != null && degree != null && actor.getDegree().getId().equals(degree.getId());
    }

    private boolean isSameBatch(User actor, Batch batch) {
        return actor.getBatch() != null && batch != null && actor.getBatch().getId().equals(batch.getId());
    }

    private void validateTimeRange(Instant from, Instant to) {
        if (from == null || to == null) {
            throw new CalendarValidationException("Both 'from' and 'to' timestamps are required.");
        }
        if (!to.isAfter(from)) {
            throw new CalendarValidationException("'to' timestamp must be after 'from' timestamp.");
        }
    }

    private Instant resolveEventInstant(Instant explicitInstant, String localDatetime, String zoneName, String fieldName) {
        if (localDatetime != null && !localDatetime.isBlank()) {
            ZoneId zone = ZoneId.of(zoneName);
            LocalDateTime ldt;
            try {
                ldt = LocalDateTime.parse(localDatetime.trim());
            } catch (DateTimeParseException ex) {
                throw new CalendarValidationException("Invalid local datetime format for " + fieldName + ".");
            }
            if (zone.getRules().getValidOffsets(ldt).isEmpty()) {
                throw new CalendarValidationException(
                        "Local time '" + ldt + "' does not exist in timezone '" + zoneName + "' due to a Daylight Saving Time gap."
                );
            }
            Instant resolved = ldt.atZone(zone).toInstant();
            return explicitInstant != null ? explicitInstant : resolved;
        }
        return explicitInstant;
    }

    private String validateAndNormalizeZone(String rawZone) {
        if (rawZone == null || rawZone.isBlank()) {
            return DEFAULT_ZONE;
        }
        String trimmed = rawZone.trim();
        try {
            return ZoneId.of(trimmed).getId();
        } catch (DateTimeException ex) {
            throw new CalendarValidationException("Invalid timezone identifier: " + trimmed);
        }
    }

    private ScopeTargets resolveAndAuthorizeScope(CalendarEventRequestDto request, User actor) {
        EventScope scope = request.getScope();
        Role role = actor.getRole();

        Faculty faculty = null;
        Degree degree = null;
        Batch batch = null;

        if (request.getBatchId() != null) {
            batch = batchRepository.findById(request.getBatchId())
                    .orElseThrow(() -> new ResourceNotFoundException("Batch not found with ID: " + request.getBatchId()));
            degree = batch.getDegree();
            faculty = degree.getFaculty();
        }

        if (request.getDegreeId() != null) {
            Degree requestedDegree = degreeRepository.findById(request.getDegreeId())
                    .orElseThrow(() -> new ResourceNotFoundException("Degree not found with ID: " + request.getDegreeId()));
            if (degree != null && !degree.getId().equals(requestedDegree.getId())) {
                throw new CalendarValidationException("Selected batch does not belong to the specified degree.");
            }
            degree = requestedDegree;
            faculty = degree.getFaculty();
        }

        if (request.getFacultyId() != null) {
            Faculty requestedFaculty = facultyRepository.findById(request.getFacultyId())
                    .orElseThrow(() -> new ResourceNotFoundException("Faculty not found with ID: " + request.getFacultyId()));
            if (faculty != null && !faculty.getId().equals(requestedFaculty.getId())) {
                throw new CalendarValidationException("Selected degree/batch does not belong to the specified faculty.");
            }
            faculty = requestedFaculty;
        }

        switch (scope) {
            case GENERAL -> {
                if (role != Role.SYSTEM_ADMIN) {
                    throw new AccessDeniedException("Only System Admins can create GENERAL calendar events.");
                }
                if (request.getFacultyId() != null || request.getDegreeId() != null || request.getBatchId() != null) {
                    throw new CalendarValidationException("GENERAL scope must not specify facultyId, degreeId, or batchId.");
                }
                faculty = null;
                degree = null;
                batch = null;
            }
            case FACULTY -> {
                if (faculty == null) {
                    throw new CalendarValidationException("FACULTY scope requires a valid facultyId.");
                }
                if (request.getDegreeId() != null || request.getBatchId() != null) {
                    throw new CalendarValidationException("FACULTY scope must not specify degreeId or batchId.");
                }
                if (role == Role.FACULTY_ADMIN) {
                    requireSameFaculty(actor, faculty.getId());
                } else if (role == Role.MAIN_REP || role == Role.SUB_REP) {
                    throw new AccessDeniedException("Representatives cannot create FACULTY-wide events.");
                }
                degree = null;
                batch = null;
            }
            case DEGREE -> {
                if (faculty == null || degree == null) {
                    throw new CalendarValidationException("DEGREE scope requires a degreeId within a faculty.");
                }
                if (request.getBatchId() != null) {
                    throw new CalendarValidationException("DEGREE scope must not specify batchId.");
                }
                if (role == Role.FACULTY_ADMIN) {
                    requireSameFaculty(actor, faculty.getId());
                } else if (role == Role.MAIN_REP || role == Role.SUB_REP) {
                    requireSameFaculty(actor, faculty.getId());
                    requireSameDegree(actor, degree.getId());
                }
                batch = null;
            }
            case BATCH -> {
                if (faculty == null || degree == null || batch == null) {
                    throw new CalendarValidationException("BATCH scope requires a batchId within a degree and faculty.");
                }
                if (role == Role.FACULTY_ADMIN) {
                    requireSameFaculty(actor, faculty.getId());
                } else if (role == Role.MAIN_REP || role == Role.SUB_REP) {
                    requireSameFaculty(actor, faculty.getId());
                    requireSameDegree(actor, degree.getId());
                    requireSameBatch(actor, batch.getId());
                }
            }
        }

        return new ScopeTargets(faculty, degree, batch);
    }

    private void requireSameFaculty(User actor, UUID targetFacultyId) {
        if (actor.getFaculty() == null || !actor.getFaculty().getId().equals(targetFacultyId)) {
            throw new AccessDeniedException("You cannot create calendar events outside your assigned faculty.");
        }
    }

    private void requireSameDegree(User actor, UUID targetDegreeId) {
        if (actor.getDegree() == null || !actor.getDegree().getId().equals(targetDegreeId)) {
            throw new AccessDeniedException("You cannot create calendar events outside your assigned degree.");
        }
    }

    private void requireSameBatch(User actor, UUID targetBatchId) {
        if (actor.getBatch() == null || !actor.getBatch().getId().equals(targetBatchId)) {
            throw new AccessDeniedException("You cannot create calendar events outside your assigned batch.");
        }
    }

    private record ScopeTargets(Faculty faculty, Degree degree, Batch batch) {
    }
}