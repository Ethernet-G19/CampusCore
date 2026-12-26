package com.campuscore.backend.service;

import com.campuscore.backend.dto.CalendarEventRequestDto;
import com.campuscore.backend.dto.CalendarEventResponseDto;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.CalendarEvent;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.EventScope;
import com.campuscore.backend.enums.EventType;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.exception.CalendarValidationException;
import com.campuscore.backend.repository.BatchRepository;
import com.campuscore.backend.repository.CalendarEventRepository;
import com.campuscore.backend.repository.DegreeRepository;
import com.campuscore.backend.repository.FacultyRepository;
import com.campuscore.backend.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class CalendarServiceTest {

    @Mock
    private CalendarEventRepository calendarEventRepository;

    @Mock
    private UserRepository userRepository;

    @Mock
    private FacultyRepository facultyRepository;

    @Mock
    private DegreeRepository degreeRepository;

    @Mock
    private BatchRepository batchRepository;

    @InjectMocks
    private CalendarService calendarService;

    private Faculty faculty;
    private Degree degree;
    private Batch batch;
    private User sysAdmin;
    private User mainRep;
    private User student;

    @BeforeEach
    void setUp() {
        UUID facultyId = UUID.randomUUID();
        UUID degreeId = UUID.randomUUID();
        UUID batchId = UUID.randomUUID();

        faculty = new Faculty();
        faculty.setId(facultyId);
        faculty.setName("Faculty of Information Technology");

        degree = new Degree();
        degree.setId(degreeId);
        degree.setName("BSc (Hons) IT");
        degree.setFaculty(faculty);

        batch = new Batch();
        batch.setId(batchId);
        batch.setName("Batch 24");
        batch.setYear("2024");
        batch.setDegree(degree);

        sysAdmin = new User();
        sysAdmin.setId(UUID.randomUUID());
        sysAdmin.setEmail("admin@campuscore.edu");
        sysAdmin.setRole(Role.SYSTEM_ADMIN);
        sysAdmin.setActivated(true);

        mainRep = new User();
        mainRep.setId(UUID.randomUUID());
        mainRep.setEmail("rep24@campuscore.edu");
        mainRep.setRole(Role.MAIN_REP);
        mainRep.setFaculty(faculty);
        mainRep.setDegree(degree);
        mainRep.setBatch(batch);
        mainRep.setActivated(true);

        student = new User();
        student.setId(UUID.randomUUID());
        student.setEmail("student24@campuscore.edu");
        student.setRole(Role.STUDENT);
        student.setFaculty(faculty);
        student.setDegree(degree);
        student.setBatch(batch);
        student.setActivated(true);
    }

    @Test
    void createEvent_batchScopeByMainRep_succeeds() {
        when(userRepository.findWithOrganizationByEmailIgnoreCase("rep24@campuscore.edu"))
                .thenReturn(Optional.of(mainRep));
        when(batchRepository.findById(batch.getId())).thenReturn(Optional.of(batch));
        when(calendarEventRepository.save(any(CalendarEvent.class))).thenAnswer(inv -> {
            CalendarEvent saved = inv.getArgument(0);
            saved.setId(UUID.randomUUID());
            return saved;
        });

        CalendarEventRequestDto req = new CalendarEventRequestDto();
        req.setTitle("IN2201 Sprint Review");
        req.setDescription("Sprint 2 review session");
        req.setEventType(EventType.EVENT);
        req.setScope(EventScope.BATCH);
        req.setBatchId(batch.getId());
        req.setStartTime(Instant.parse("2026-11-20T04:00:00Z"));
        req.setEndTime(Instant.parse("2026-11-20T05:30:00Z"));

        CalendarEventResponseDto res = calendarService.createEvent(req, "rep24@campuscore.edu");

        assertNotNull(res.id());
        assertEquals(EventScope.BATCH, res.scope());
        assertEquals(batch.getId(), res.batchId());
        assertEquals("Asia/Colombo", res.timezone());
    }

    @Test
    void createEvent_generalScopeByNonAdmin_throwsAccessDenied() {
        when(userRepository.findWithOrganizationByEmailIgnoreCase("rep24@campuscore.edu"))
                .thenReturn(Optional.of(mainRep));

        CalendarEventRequestDto req = new CalendarEventRequestDto();
        req.setTitle("Convocation");
        req.setEventType(EventType.EVENT);
        req.setScope(EventScope.GENERAL);
        req.setStartTime(Instant.parse("2026-11-20T04:00:00Z"));
        req.setEndTime(Instant.parse("2026-11-20T06:00:00Z"));

        assertThrows(AccessDeniedException.class,
                () -> calendarService.createEvent(req, "rep24@campuscore.edu"));
    }

    @Test
    void createEvent_invalidTimeRange_throwsValidationException() {
        when(userRepository.findWithOrganizationByEmailIgnoreCase("admin@campuscore.edu"))
                .thenReturn(Optional.of(sysAdmin));

        CalendarEventRequestDto req = new CalendarEventRequestDto();
        req.setTitle("Invalid Slot");
        req.setEventType(EventType.LECTURE);
        req.setScope(EventScope.GENERAL);
        req.setStartTime(Instant.parse("2026-11-20T06:00:00Z"));
        req.setEndTime(Instant.parse("2026-11-20T06:00:00Z"));

        assertThrows(CalendarValidationException.class,
                () -> calendarService.createEvent(req, "admin@campuscore.edu"));
    }

    @Test
    void getEvents_studentQueriesScopedEventsInRange() {
        when(userRepository.findWithOrganizationByEmailIgnoreCase("student24@campuscore.edu"))
                .thenReturn(Optional.of(student));
        when(calendarEventRepository.findScopedEventsInRange(
                any(Instant.class), any(Instant.class),
                any(UUID.class), any(UUID.class), any(UUID.class)))
                .thenReturn(List.of());

        List<CalendarEventResponseDto> events = calendarService.getEvents(
                Instant.parse("2026-11-19T00:00:00Z"),
                Instant.parse("2026-11-21T00:00:00Z"),
                "student24@campuscore.edu"
        );

        assertEquals(0, events.size());
        verify(calendarEventRepository).findScopedEventsInRange(
                Instant.parse("2026-11-19T00:00:00Z"),
                Instant.parse("2026-11-21T00:00:00Z"),
                faculty.getId(),
                degree.getId(),
                batch.getId()
        );
    }

    @Test
    void updateEvent_updatesOwnedBatchEvent() {
        UUID eventId = UUID.randomUUID();
        CalendarEvent existing = new CalendarEvent();
        existing.setId(eventId);
        existing.setScope(EventScope.BATCH);
        existing.setCreatedBy(mainRep);
        existing.setFaculty(faculty);
        existing.setDegree(degree);
        existing.setBatch(batch);

        when(userRepository.findWithOrganizationByEmailIgnoreCase("rep24@campuscore.edu"))
                .thenReturn(Optional.of(mainRep));
        when(calendarEventRepository.findById(eventId)).thenReturn(Optional.of(existing));
        when(batchRepository.findById(batch.getId())).thenReturn(Optional.of(batch));
        when(calendarEventRepository.save(any(CalendarEvent.class))).thenAnswer(inv -> inv.getArgument(0));

        CalendarEventRequestDto req = new CalendarEventRequestDto();
        req.setTitle("Updated Lecture");
        req.setEventType(EventType.LECTURE);
        req.setScope(EventScope.BATCH);
        req.setBatchId(batch.getId());
        req.setStartTime(Instant.parse("2026-11-20T04:00:00Z"));
        req.setEndTime(Instant.parse("2026-11-20T06:00:00Z"));
        req.setTimezone("Asia/Colombo");

        CalendarEventResponseDto res = calendarService.updateEvent(eventId, req, "rep24@campuscore.edu");
        assertEquals("Updated Lecture", res.title());
        assertNotNull(res.batchId());
    }

    @Test
    void updateEvent_unauthorizedStudent_throwsAccessDenied() {
        UUID eventId = UUID.randomUUID();
        CalendarEvent existing = new CalendarEvent();
        existing.setId(eventId);
        existing.setCreatedBy(mainRep);
        existing.setFaculty(faculty);
        existing.setDegree(degree);
        existing.setBatch(batch);

        when(userRepository.findWithOrganizationByEmailIgnoreCase("student24@campuscore.edu"))
                .thenReturn(Optional.of(student));
        when(calendarEventRepository.findById(eventId)).thenReturn(Optional.of(existing));

        CalendarEventRequestDto req = new CalendarEventRequestDto();
        req.setTitle("Hacked Lecture");
        req.setEventType(EventType.LECTURE);
        req.setScope(EventScope.BATCH);
        req.setBatchId(batch.getId());
        req.setStartTime(Instant.parse("2026-11-20T04:00:00Z"));
        req.setEndTime(Instant.parse("2026-11-20T06:00:00Z"));

        assertThrows(AccessDeniedException.class,
                () -> calendarService.updateEvent(eventId, req, "student24@campuscore.edu"));
    }

    @Test
    void updateEvent_toUnauthorizedScope_throwsAccessDenied() {
        UUID eventId = UUID.randomUUID();
        CalendarEvent existing = new CalendarEvent();
        existing.setId(eventId);
        existing.setScope(EventScope.BATCH);
        existing.setCreatedBy(mainRep);
        existing.setFaculty(faculty);
        existing.setDegree(degree);
        existing.setBatch(batch);

        when(userRepository.findWithOrganizationByEmailIgnoreCase("rep24@campuscore.edu"))
                .thenReturn(Optional.of(mainRep));
        when(calendarEventRepository.findById(eventId)).thenReturn(Optional.of(existing));

        CalendarEventRequestDto req = new CalendarEventRequestDto();
        req.setTitle("Promoted to General");
        req.setEventType(EventType.EVENT);
        req.setScope(EventScope.GENERAL);
        req.setStartTime(Instant.parse("2026-11-20T04:00:00Z"));
        req.setEndTime(Instant.parse("2026-11-20T06:00:00Z"));

        assertThrows(AccessDeniedException.class,
                () -> calendarService.updateEvent(eventId, req, "rep24@campuscore.edu"));
    }

    @Test
    void createEvent_invalidTimezone_throwsCalendarValidationException() {
        when(userRepository.findWithOrganizationByEmailIgnoreCase("admin@campuscore.edu"))
                .thenReturn(Optional.of(sysAdmin));

        CalendarEventRequestDto req = new CalendarEventRequestDto();
        req.setTitle("Bad TZ Event");
        req.setEventType(EventType.EVENT);
        req.setScope(EventScope.GENERAL);
        req.setStartTime(Instant.parse("2026-11-20T04:00:00Z"));
        req.setEndTime(Instant.parse("2026-11-20T06:00:00Z"));
        req.setTimezone("+99:00");

        assertThrows(CalendarValidationException.class,
                () -> calendarService.createEvent(req, "admin@campuscore.edu"));
    }

    @Test
    void createEvent_dstSpringForwardGap_throwsCalendarValidationException() {
        when(userRepository.findWithOrganizationByEmailIgnoreCase("admin@campuscore.edu"))
                .thenReturn(Optional.of(sysAdmin));

        CalendarEventRequestDto req = new CalendarEventRequestDto();
        req.setTitle("DST Gap Event");
        req.setEventType(EventType.EVENT);
        req.setScope(EventScope.GENERAL);
        req.setLocalStartTime("2026-03-08T02:30:00");
        req.setLocalEndTime("2026-03-08T03:30:00");
        req.setTimezone("America/New_York");

        assertThrows(CalendarValidationException.class,
                () -> calendarService.createEvent(req, "admin@campuscore.edu"));
    }

    @Test
    void reassignedRepCannotEditOrDeleteFormerBatchEvent_andCanModifyIsFalse() {
        Batch otherBatch = new Batch();
        otherBatch.setId(UUID.randomUUID());
        otherBatch.setName("Batch 25");
        otherBatch.setYear("2025");
        otherBatch.setDegree(degree);

        User reassignedRep = new User();
        reassignedRep.setId(mainRep.getId()); // same author ID
        reassignedRep.setEmail("rep24@campuscore.edu");
        reassignedRep.setRole(Role.MAIN_REP);
        reassignedRep.setFaculty(faculty);
        reassignedRep.setDegree(degree);
        reassignedRep.setBatch(otherBatch); // reassigned to a different batch
        reassignedRep.setActivated(true);

        UUID eventId = UUID.randomUUID();
        CalendarEvent formerBatchEvent = new CalendarEvent();
        formerBatchEvent.setId(eventId);
        formerBatchEvent.setTitle("Former Batch Event");
        formerBatchEvent.setEventType(EventType.LECTURE);
        formerBatchEvent.setScope(EventScope.BATCH);
        formerBatchEvent.setFaculty(faculty);
        formerBatchEvent.setDegree(degree);
        formerBatchEvent.setBatch(batch);
        formerBatchEvent.setStartTime(Instant.parse("2026-11-20T04:00:00Z"));
        formerBatchEvent.setEndTime(Instant.parse("2026-11-20T06:00:00Z"));
        formerBatchEvent.setTimezone("Asia/Colombo");
        formerBatchEvent.setCreatedBy(mainRep);

        when(userRepository.findWithOrganizationByEmailIgnoreCase("rep24@campuscore.edu"))
                .thenReturn(Optional.of(reassignedRep));
        when(calendarEventRepository.findById(eventId)).thenReturn(Optional.of(formerBatchEvent));
        when(calendarEventRepository.findScopedEventsInRange(
                any(Instant.class), any(Instant.class), any(), any(), any()))
                .thenReturn(List.of(formerBatchEvent));

        CalendarEventRequestDto updateReq = new CalendarEventRequestDto();
        updateReq.setTitle("Move to new batch");
        updateReq.setEventType(EventType.LECTURE);
        updateReq.setScope(EventScope.BATCH);
        updateReq.setBatchId(otherBatch.getId());
        updateReq.setStartTime(Instant.parse("2026-11-20T04:00:00Z"));
        updateReq.setEndTime(Instant.parse("2026-11-20T06:00:00Z"));

        assertThrows(AccessDeniedException.class,
                () -> calendarService.updateEvent(eventId, updateReq, "rep24@campuscore.edu"));
        assertThrows(AccessDeniedException.class,
                () -> calendarService.deleteEvent(eventId, "rep24@campuscore.edu"));

        List<CalendarEventResponseDto> listed = calendarService.getEvents(
                Instant.parse("2026-11-19T00:00:00Z"),
                Instant.parse("2026-11-21T00:00:00Z"),
                "rep24@campuscore.edu"
        );
        assertEquals(1, listed.size());
        org.junit.jupiter.api.Assertions.assertFalse(listed.get(0).canModify());
    }

    @Test
    void facultyAdminOversightPermittedInCurrentFaculty_deniedAfterReassignment() {
        User currentFacultyAdmin = new User();
        currentFacultyAdmin.setId(UUID.randomUUID());
        currentFacultyAdmin.setEmail("fa@campuscore.edu");
        currentFacultyAdmin.setRole(Role.FACULTY_ADMIN);
        currentFacultyAdmin.setFaculty(faculty);
        currentFacultyAdmin.setActivated(true);

        UUID eventId = UUID.randomUUID();
        CalendarEvent repEvent = new CalendarEvent();
        repEvent.setId(eventId);
        repEvent.setTitle("Rep Batch Event");
        repEvent.setEventType(EventType.LECTURE);
        repEvent.setScope(EventScope.BATCH);
        repEvent.setFaculty(faculty);
        repEvent.setDegree(degree);
        repEvent.setBatch(batch);
        repEvent.setStartTime(Instant.parse("2026-11-20T04:00:00Z"));
        repEvent.setEndTime(Instant.parse("2026-11-20T06:00:00Z"));
        repEvent.setTimezone("Asia/Colombo");
        repEvent.setCreatedBy(mainRep);

        when(userRepository.findWithOrganizationByEmailIgnoreCase("fa@campuscore.edu"))
                .thenReturn(Optional.of(currentFacultyAdmin));
        when(calendarEventRepository.findById(eventId)).thenReturn(Optional.of(repEvent));
        when(batchRepository.findById(batch.getId())).thenReturn(Optional.of(batch));
        when(calendarEventRepository.save(any(CalendarEvent.class))).thenAnswer(inv -> inv.getArgument(0));

        CalendarEventRequestDto req = new CalendarEventRequestDto();
        req.setTitle("Faculty Admin Oversight Update");
        req.setEventType(EventType.LECTURE);
        req.setScope(EventScope.BATCH);
        req.setBatchId(batch.getId());
        req.setStartTime(Instant.parse("2026-11-20T04:00:00Z"));
        req.setEndTime(Instant.parse("2026-11-20T06:00:00Z"));

        CalendarEventResponseDto updated = calendarService.updateEvent(eventId, req, "fa@campuscore.edu");
        assertEquals("Faculty Admin Oversight Update", updated.title());

        // Now reassign the Faculty Admin to another faculty and confirm they lose modify/delete rights
        Faculty otherFaculty = new Faculty();
        otherFaculty.setId(UUID.randomUUID());
        otherFaculty.setName("Faculty of Engineering");
        currentFacultyAdmin.setFaculty(otherFaculty);
        repEvent.setCreatedBy(currentFacultyAdmin);

        assertThrows(AccessDeniedException.class,
                () -> calendarService.updateEvent(eventId, req, "fa@campuscore.edu"));
        assertThrows(AccessDeniedException.class,
                () -> calendarService.deleteEvent(eventId, "fa@campuscore.edu"));
    }

    @Test
    void generalScopeRejectsFacultyIdPayload_andFacultyAdminCannotModifyGeneralEvent() {
        when(userRepository.findWithOrganizationByEmailIgnoreCase("admin@campuscore.edu"))
                .thenReturn(Optional.of(sysAdmin));
        when(facultyRepository.findById(faculty.getId())).thenReturn(Optional.of(faculty));

        CalendarEventRequestDto badGeneralReq = new CalendarEventRequestDto();
        badGeneralReq.setTitle("General With Faculty");
        badGeneralReq.setEventType(EventType.EVENT);
        badGeneralReq.setScope(EventScope.GENERAL);
        badGeneralReq.setFacultyId(faculty.getId());
        badGeneralReq.setStartTime(Instant.parse("2026-11-20T04:00:00Z"));
        badGeneralReq.setEndTime(Instant.parse("2026-11-20T06:00:00Z"));

        assertThrows(CalendarValidationException.class,
                () -> calendarService.createEvent(badGeneralReq, "admin@campuscore.edu"));

        User facultyAdmin = new User();
        facultyAdmin.setId(UUID.randomUUID());
        facultyAdmin.setEmail("fa@campuscore.edu");
        facultyAdmin.setRole(Role.FACULTY_ADMIN);
        facultyAdmin.setFaculty(faculty);
        facultyAdmin.setActivated(true);

        UUID generalEventId = UUID.randomUUID();
        CalendarEvent generalEvent = new CalendarEvent();
        generalEvent.setId(generalEventId);
        generalEvent.setTitle("Campus General Event");
        generalEvent.setEventType(EventType.EVENT);
        generalEvent.setScope(EventScope.GENERAL);
        generalEvent.setFaculty(faculty); // Even if legacy/synthetic row had a faculty
        generalEvent.setStartTime(Instant.parse("2026-11-20T04:00:00Z"));
        generalEvent.setEndTime(Instant.parse("2026-11-20T06:00:00Z"));
        generalEvent.setTimezone("Asia/Colombo");
        generalEvent.setCreatedBy(sysAdmin);

        when(userRepository.findWithOrganizationByEmailIgnoreCase("fa@campuscore.edu"))
                .thenReturn(Optional.of(facultyAdmin));
        when(calendarEventRepository.findById(generalEventId)).thenReturn(Optional.of(generalEvent));

        CalendarEventRequestDto editReq = new CalendarEventRequestDto();
        editReq.setTitle("Tampered General");
        editReq.setEventType(EventType.EVENT);
        editReq.setScope(EventScope.FACULTY);
        editReq.setFacultyId(faculty.getId());
        editReq.setStartTime(Instant.parse("2026-11-20T04:00:00Z"));
        editReq.setEndTime(Instant.parse("2026-11-20T06:00:00Z"));

        assertThrows(AccessDeniedException.class,
                () -> calendarService.updateEvent(generalEventId, editReq, "fa@campuscore.edu"));
        assertThrows(AccessDeniedException.class,
                () -> calendarService.deleteEvent(generalEventId, "fa@campuscore.edu"));
    }
}