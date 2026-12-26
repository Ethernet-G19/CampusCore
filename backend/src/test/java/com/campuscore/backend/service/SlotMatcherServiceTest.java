package com.campuscore.backend.service;

import com.campuscore.backend.dto.SlotMatchRequestDto;
import com.campuscore.backend.dto.SlotMatchResponseDto;
import com.campuscore.backend.dto.SlotMatcherConsentDto;
import com.campuscore.backend.dto.SlotMatcherConsentRequestDto;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.entity.UserBusySlot;
import com.campuscore.backend.exception.CalendarValidationException;
import com.campuscore.backend.repository.CalendarEventRepository;
import com.campuscore.backend.repository.SlotMatcherConsentRepository;
import com.campuscore.backend.repository.UserBusySlotRepository;
import com.campuscore.backend.repository.UserRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.exc.InvalidFormatException;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.time.Instant;
import java.time.LocalTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SlotMatcherServiceTest {

    @Mock
    private UserBusySlotRepository userBusySlotRepository;

    @Mock
    private SlotMatcherConsentRepository slotMatcherConsentRepository;

    @Mock
    private CalendarEventRepository calendarEventRepository;

    @Mock
    private UserRepository userRepository;

    @InjectMocks
    private SlotMatcherService slotMatcherService;

    private Faculty faculty;
    private Degree degree;
    private Batch batch;
    private User actor;

    @BeforeEach
    void setUp() {
        faculty = new Faculty();
        faculty.setId(UUID.randomUUID());
        faculty.setName("Faculty of Information Technology");

        degree = new Degree();
        degree.setId(UUID.randomUUID());
        degree.setName("BSc (Hons) IT");
        degree.setFaculty(faculty);

        batch = new Batch();
        batch.setId(UUID.randomUUID());
        batch.setName("Batch 24");
        batch.setYear("2024");
        batch.setDegree(degree);

        actor = new User();
        actor.setId(UUID.randomUUID());
        actor.setEmail("member24@campuscore.edu");
        actor.setFaculty(faculty);
        actor.setDegree(degree);
        actor.setBatch(batch);
        actor.setActivated(true);
    }

    @Test
    void searchFreeSlots_mergesOverlappingBusyBlocksAndFiltersMinDuration() {
        // Window: Friday Nov 20, 2026 09:00 to 13:00 Asia/Colombo (03:30 to 07:30 UTC)
        // ISO dayOfWeek for Friday = 5
        when(userRepository.findWithOrganizationByEmailIgnoreCase("member24@campuscore.edu"))
                .thenReturn(Optional.of(actor));
        when(slotMatcherConsentRepository.countConsentedParticipantsInBatch(batch.getId())).thenReturn(4L);
        when(calendarEventRepository.findEventsAffectingBatchInRange(
                any(Instant.class), any(Instant.class), any(), any(), any()))
                .thenReturn(List.of());

        User user2 = new User();
        user2.setId(UUID.randomUUID());
        user2.setEmail("member2@campuscore.edu");
        User user3 = new User();
        user3.setId(UUID.randomUUID());
        user3.setEmail("member3@campuscore.edu");

        UserBusySlot slotA = new UserBusySlot();
        slotA.setId(UUID.randomUUID());
        slotA.setUser(actor);
        slotA.setDayOfWeek((short) 5);
        slotA.setStartTime(LocalTime.of(9, 30));
        slotA.setEndTime(LocalTime.of(10, 15));
        slotA.setZoneId("Asia/Colombo");
        slotA.setActive(true);

        // Overlapping / touching with slotA (10:15 to 11:00)
        UserBusySlot slotB = new UserBusySlot();
        slotB.setId(UUID.randomUUID());
        slotB.setUser(user2);
        slotB.setDayOfWeek((short) 5);
        slotB.setStartTime(LocalTime.of(10, 15));
        slotB.setEndTime(LocalTime.of(11, 0));
        slotB.setZoneId("Asia/Colombo");
        slotB.setActive(true);

        // 10-minute gap between 12:00 and 12:10 -> filtered out when minDurationMinutes = 30
        UserBusySlot slotC = new UserBusySlot();
        slotC.setId(UUID.randomUUID());
        slotC.setUser(user3);
        slotC.setDayOfWeek((short) 5);
        slotC.setStartTime(LocalTime.of(12, 10));
        slotC.setEndTime(LocalTime.of(13, 0));
        slotC.setZoneId("Asia/Colombo");
        slotC.setActive(true);

        when(userBusySlotRepository.findActiveSlotsForBatch(batch.getId()))
                .thenReturn(List.of(slotA, slotB, slotC));

        SlotMatchRequestDto req = new SlotMatchRequestDto();
        req.setFrom(Instant.parse("2026-11-20T03:30:00Z")); // 09:00 +05:30
        req.setTo(Instant.parse("2026-11-20T07:30:00Z"));   // 13:00 +05:30
        req.setMinDurationMinutes(30);
        req.setZoneId("Asia/Colombo");

        SlotMatchResponseDto res = slotMatcherService.searchFreeSlots(req, "member24@campuscore.edu");

        assertEquals(4L, res.participantCount());
        // Free gaps: 09:00-09:30 (30m) and 11:00-12:10 quantized to 11:00-12:00 (60m). 12:00-12:10 excluded.
        assertEquals(2, res.freeSlots().size());
        assertEquals(30L, res.freeSlots().get(0).durationMinutes());
        assertEquals(60L, res.freeSlots().get(1).durationMinutes());
    }

    @Test
    void searchFreeSlots_rejectsWindowExceeding14Days() {
        when(userRepository.findWithOrganizationByEmailIgnoreCase("member24@campuscore.edu"))
                .thenReturn(Optional.of(actor));

        SlotMatchRequestDto req = new SlotMatchRequestDto();
        req.setFrom(Instant.parse("2026-11-19T00:00:00Z"));
        req.setTo(Instant.parse("2026-12-03T00:00:01Z")); // 14 days + 1 second
        req.setMinDurationMinutes(30);

        assertThrows(CalendarValidationException.class,
                () -> slotMatcherService.searchFreeSlots(req, "member24@campuscore.edu"));
    }

    @Test
    void searchFreeSlots_rejectsDurationUnder15Minutes_andAccepts15To31() {
        when(userRepository.findWithOrganizationByEmailIgnoreCase("member24@campuscore.edu"))
                .thenReturn(Optional.of(actor));

        SlotMatchRequestDto req14 = new SlotMatchRequestDto();
        req14.setFrom(Instant.parse("2026-11-19T04:00:00Z"));
        req14.setTo(Instant.parse("2026-11-19T06:00:00Z"));
        req14.setMinDurationMinutes(14);

        assertThrows(CalendarValidationException.class,
                () -> slotMatcherService.searchFreeSlots(req14, "member24@campuscore.edu"));

        when(slotMatcherConsentRepository.countConsentedParticipantsInBatch(batch.getId())).thenReturn(3L);
        when(calendarEventRepository.findEventsAffectingBatchInRange(
                any(Instant.class), any(Instant.class), any(), any(), any()))
                .thenReturn(List.of());

        User u2 = new User();
        u2.setId(UUID.randomUUID());
        User u3 = new User();
        u3.setId(UUID.randomUUID());

        // Busy 09:15-10:00 +05:30 (leaves 09:00-09:15 = 15m and 10:00-10:31 = 31m quantized to 30m)
        UserBusySlot s1 = new UserBusySlot();
        s1.setId(UUID.randomUUID());
        s1.setUser(actor);
        s1.setDayOfWeek((short) 5);
        s1.setStartTime(LocalTime.of(9, 15));
        s1.setEndTime(LocalTime.of(10, 0));
        s1.setZoneId("Asia/Colombo");
        s1.setActive(true);

        UserBusySlot s2 = new UserBusySlot();
        s2.setId(UUID.randomUUID());
        s2.setUser(u2);
        s2.setDayOfWeek((short) 5);
        s2.setStartTime(LocalTime.of(9, 15));
        s2.setEndTime(LocalTime.of(10, 0));
        s2.setZoneId("Asia/Colombo");
        s2.setActive(true);

        UserBusySlot s3 = new UserBusySlot();
        s3.setId(UUID.randomUUID());
        s3.setUser(u3);
        s3.setDayOfWeek((short) 5);
        s3.setStartTime(LocalTime.of(9, 15));
        s3.setEndTime(LocalTime.of(10, 0));
        s3.setZoneId("Asia/Colombo");
        s3.setActive(true);

        when(userBusySlotRepository.findActiveSlotsForBatch(batch.getId()))
                .thenReturn(List.of(s1, s2, s3));

        for (int mins : List.of(15, 29, 30, 31)) {
            SlotMatchRequestDto okReq = new SlotMatchRequestDto();
            okReq.setFrom(Instant.parse("2026-11-20T03:30:00Z")); // 09:00 +05:30
            okReq.setTo(Instant.parse("2026-11-20T05:15:00Z"));   // 10:45 +05:30
            okReq.setMinDurationMinutes(mins);
            okReq.setZoneId("Asia/Colombo");
            SlotMatchResponseDto okRes = slotMatcherService.searchFreeSlots(okReq, "member24@campuscore.edu");
            if (mins == 15) {
                assertEquals(2, okRes.freeSlots().size());
                assertEquals(15L, okRes.freeSlots().get(0).durationMinutes());
                assertEquals(45L, okRes.freeSlots().get(1).durationMinutes());
            } else {
                assertEquals(1, okRes.freeSlots().size());
                assertEquals(45L, okRes.freeSlots().get(0).durationMinutes());
            }
        }
    }

    @Test
    void searchFreeSlots_rejectsCrossBatchQuery() {
        when(userRepository.findWithOrganizationByEmailIgnoreCase("member24@campuscore.edu"))
                .thenReturn(Optional.of(actor));

        SlotMatchRequestDto req = new SlotMatchRequestDto();
        req.setBatchId(UUID.randomUUID()); // Different batch
        req.setFrom(Instant.parse("2026-11-19T04:00:00Z"));
        req.setTo(Instant.parse("2026-11-19T08:00:00Z"));
        req.setMinDurationMinutes(30);

        assertThrows(AccessDeniedException.class,
                () -> slotMatcherService.searchFreeSlots(req, "member24@campuscore.edu"));
    }

    @Test
    void searchFreeSlots_withFewerThanThreeParticipants_returnsEmptyForPrivacy() {
        when(userRepository.findWithOrganizationByEmailIgnoreCase("member24@campuscore.edu"))
                .thenReturn(Optional.of(actor));
        when(slotMatcherConsentRepository.countConsentedParticipantsInBatch(batch.getId())).thenReturn(2L);

        SlotMatchRequestDto req = new SlotMatchRequestDto();
        req.setFrom(Instant.parse("2026-11-20T03:30:00Z"));
        req.setTo(Instant.parse("2026-11-20T07:30:00Z"));
        req.setMinDurationMinutes(30);

        SlotMatchResponseDto res = slotMatcherService.searchFreeSlots(req, "member24@campuscore.edu");
        assertEquals(2L, res.participantCount());
        assertEquals(0, res.freeSlots().size());
    }

    @Test
    void searchFreeSlots_whenOnlyOneOfTenBatchMembersConsented_reportsOneAndSuppresses() {
        when(userRepository.findWithOrganizationByEmailIgnoreCase("member24@campuscore.edu"))
                .thenReturn(Optional.of(actor));
        when(slotMatcherConsentRepository.countConsentedParticipantsInBatch(batch.getId())).thenReturn(1L);

        SlotMatchRequestDto req = new SlotMatchRequestDto();
        req.setFrom(Instant.parse("2026-11-20T03:30:00Z"));
        req.setTo(Instant.parse("2026-11-20T07:30:00Z"));
        req.setMinDurationMinutes(30);

        SlotMatchResponseDto res = slotMatcherService.searchFreeSlots(req, "member24@campuscore.edu");
        assertEquals(1L, res.participantCount());
        assertEquals(0, res.freeSlots().size());
        assertEquals(
                "Results suppressed for privacy: at least 3 consenting batch members are required.",
                res.statusNote());
    }

    @Test
    void searchFreeSlots_crossTimezoneWeeklyRecurrenceAcrossMidnight() {
        // Window: Saturday Nov 21, 2026 00:00 to 06:00 Asia/Colombo (Friday Nov 20 18:30 to Saturday Nov 21 00:30 UTC)
        // In America/New_York (EST, UTC-5), Friday Nov 20 13:30 to 19:30 -> dayOfWeek = 5 (Friday)
        when(userRepository.findWithOrganizationByEmailIgnoreCase("member24@campuscore.edu"))
                .thenReturn(Optional.of(actor));
        when(slotMatcherConsentRepository.countConsentedParticipantsInBatch(batch.getId())).thenReturn(5L);
        when(calendarEventRepository.findEventsAffectingBatchInRange(
                any(Instant.class), any(Instant.class), any(), any(), any()))
                .thenReturn(List.of());

        User user2 = new User();
        user2.setId(UUID.randomUUID());
        User user3 = new User();
        user3.setId(UUID.randomUUID());

        UserBusySlot nySlot = new UserBusySlot();
        nySlot.setId(UUID.randomUUID());
        nySlot.setUser(actor);
        nySlot.setDayOfWeek((short) 5); // Friday in America/New_York
        nySlot.setStartTime(LocalTime.of(14, 0)); // 19:00 UTC = 00:30 Asia/Colombo (Saturday)
        nySlot.setEndTime(LocalTime.of(16, 0));   // 21:00 UTC = 02:30 Asia/Colombo (Saturday)
        nySlot.setZoneId("America/New_York");
        nySlot.setActive(true);

        UserBusySlot nySlot2 = new UserBusySlot();
        nySlot2.setId(UUID.randomUUID());
        nySlot2.setUser(user2);
        nySlot2.setDayOfWeek((short) 5);
        nySlot2.setStartTime(LocalTime.of(14, 30));
        nySlot2.setEndTime(LocalTime.of(15, 30));
        nySlot2.setZoneId("America/New_York");
        nySlot2.setActive(true);

        UserBusySlot nySlot3 = new UserBusySlot();
        nySlot3.setId(UUID.randomUUID());
        nySlot3.setUser(user3);
        nySlot3.setDayOfWeek((short) 5);
        nySlot3.setStartTime(LocalTime.of(15, 0));
        nySlot3.setEndTime(LocalTime.of(16, 0));
        nySlot3.setZoneId("America/New_York");
        nySlot3.setActive(true);

        when(userBusySlotRepository.findActiveSlotsForBatch(batch.getId()))
                .thenReturn(List.of(nySlot, nySlot2, nySlot3));

        SlotMatchRequestDto req = new SlotMatchRequestDto();
        req.setFrom(Instant.parse("2026-11-20T18:30:00Z"));
        req.setTo(Instant.parse("2026-11-21T00:30:00Z"));
        req.setMinDurationMinutes(30);
        req.setZoneId("Asia/Colombo");

        SlotMatchResponseDto res = slotMatcherService.searchFreeSlots(req, "member24@campuscore.edu");
        assertEquals(2, res.freeSlots().size());
        assertEquals(Instant.parse("2026-11-20T18:30:00Z"), res.freeSlots().get(0).startTime());
        assertEquals(Instant.parse("2026-11-20T19:00:00Z"), res.freeSlots().get(0).endTime());
        assertEquals(Instant.parse("2026-11-20T21:00:00Z"), res.freeSlots().get(1).startTime());
        assertEquals(Instant.parse("2026-11-21T00:30:00Z"), res.freeSlots().get(1).endTime());
    }

    @Test
    void searchFreeSlots_invalidTimezone_throwsCalendarValidationException() {
        when(userRepository.findWithOrganizationByEmailIgnoreCase("member24@campuscore.edu"))
                .thenReturn(Optional.of(actor));

        SlotMatchRequestDto req = new SlotMatchRequestDto();
        req.setFrom(Instant.parse("2026-11-20T03:30:00Z"));
        req.setTo(Instant.parse("2026-11-20T07:30:00Z"));
        req.setMinDurationMinutes(30);
        req.setZoneId("+99:00");

        assertThrows(CalendarValidationException.class,
                () -> slotMatcherService.searchFreeSlots(req, "member24@campuscore.edu"));
    }

    @Test
    void searchFreeSlots_whenThreeBatchContributorsExistOverall_returnsFreeSlotsRegardlessOfWindowOverlap() {
        when(userRepository.findWithOrganizationByEmailIgnoreCase("member24@campuscore.edu"))
                .thenReturn(Optional.of(actor));
        when(slotMatcherConsentRepository.countConsentedParticipantsInBatch(batch.getId())).thenReturn(3L);
        when(calendarEventRepository.findEventsAffectingBatchInRange(
                any(Instant.class), any(Instant.class), any(), any(), any()))
                .thenReturn(List.of());

        User user2 = new User();
        user2.setId(UUID.randomUUID());
        User user3 = new User();
        user3.setId(UUID.randomUUID());

        // Only actor overlaps Friday Nov 20 (10:00-11:00); user2 and user3 only have Tuesday slots.
        UserBusySlot fridaySlot = new UserBusySlot();
        fridaySlot.setId(UUID.randomUUID());
        fridaySlot.setUser(actor);
        fridaySlot.setDayOfWeek((short) 5);
        fridaySlot.setStartTime(LocalTime.of(10, 0));
        fridaySlot.setEndTime(LocalTime.of(11, 0));
        fridaySlot.setZoneId("Asia/Colombo");
        fridaySlot.setActive(true);

        UserBusySlot tuesdaySlot2 = new UserBusySlot();
        tuesdaySlot2.setId(UUID.randomUUID());
        tuesdaySlot2.setUser(user2);
        tuesdaySlot2.setDayOfWeek((short) 2);
        tuesdaySlot2.setStartTime(LocalTime.of(10, 0));
        tuesdaySlot2.setEndTime(LocalTime.of(11, 0));
        tuesdaySlot2.setZoneId("Asia/Colombo");
        tuesdaySlot2.setActive(true);

        UserBusySlot tuesdaySlot3 = new UserBusySlot();
        tuesdaySlot3.setId(UUID.randomUUID());
        tuesdaySlot3.setUser(user3);
        tuesdaySlot3.setDayOfWeek((short) 2);
        tuesdaySlot3.setStartTime(LocalTime.of(10, 0));
        tuesdaySlot3.setEndTime(LocalTime.of(11, 0));
        tuesdaySlot3.setZoneId("Asia/Colombo");
        tuesdaySlot3.setActive(true);

        when(userBusySlotRepository.findActiveSlotsForBatch(batch.getId()))
                .thenReturn(List.of(fridaySlot, tuesdaySlot2, tuesdaySlot3));

        SlotMatchRequestDto req = new SlotMatchRequestDto();
        req.setFrom(Instant.parse("2026-11-20T03:30:00Z")); // Friday 09:00 +05:30
        req.setTo(Instant.parse("2026-11-20T07:30:00Z"));   // Friday 13:00 +05:30
        req.setMinDurationMinutes(30);
        req.setZoneId("Asia/Colombo");

        SlotMatchResponseDto res = slotMatcherService.searchFreeSlots(req, "member24@campuscore.edu");
        assertEquals(3L, res.participantCount());
        assertEquals(2, res.freeSlots().size());
        assertEquals(Instant.parse("2026-11-20T03:30:00Z"), res.freeSlots().get(0).startTime());
        assertEquals(Instant.parse("2026-11-20T04:30:00Z"), res.freeSlots().get(0).endTime());
        assertEquals(Instant.parse("2026-11-20T05:30:00Z"), res.freeSlots().get(1).startTime());
        assertEquals(Instant.parse("2026-11-20T07:30:00Z"), res.freeSlots().get(1).endTime());

        // All-free window (Wednesday Nov 18, zero overlapping busy slots) still returns full free window when >= 3 consenting participants exist
        SlotMatchRequestDto allFreeReq = new SlotMatchRequestDto();
        allFreeReq.setFrom(Instant.parse("2026-11-18T03:30:00Z"));
        allFreeReq.setTo(Instant.parse("2026-11-18T07:30:00Z"));
        allFreeReq.setMinDurationMinutes(30);
        allFreeReq.setZoneId("Asia/Colombo");
        SlotMatchResponseDto allFreeRes = slotMatcherService.searchFreeSlots(allFreeReq, "member24@campuscore.edu");
        assertEquals(3L, allFreeRes.participantCount());
        assertEquals(1, allFreeRes.freeSlots().size());
        assertEquals(Instant.parse("2026-11-18T03:30:00Z"), allFreeRes.freeSlots().get(0).startTime());
        assertEquals(Instant.parse("2026-11-18T07:30:00Z"), allFreeRes.freeSlots().get(0).endTime());

        // Withdrawal reducing consenting participants to 2 immediately drops participantCount and suppresses results
        when(slotMatcherConsentRepository.countConsentedParticipantsInBatch(batch.getId())).thenReturn(2L);
        SlotMatchResponseDto withdrawnRes = slotMatcherService.searchFreeSlots(req, "member24@campuscore.edu");
        assertEquals(2L, withdrawnRes.participantCount());
        assertEquals(0, withdrawnRes.freeSlots().size());
        assertEquals(
                "Results suppressed for privacy: at least 3 consenting batch members are required.",
                withdrawnRes.statusNote());
    }

    @Test
    void searchFreeSlots_quantizesOddMinuteBusyBlockToFixed15MinuteGridInAsiaColombo() {
        // Window: Friday Nov 20, 2026 08:00 to 13:00 Asia/Colombo (02:30 to 07:30 UTC)
        when(userRepository.findWithOrganizationByEmailIgnoreCase("member24@campuscore.edu"))
                .thenReturn(Optional.of(actor));
        when(slotMatcherConsentRepository.countConsentedParticipantsInBatch(batch.getId())).thenReturn(3L);
        when(calendarEventRepository.findEventsAffectingBatchInRange(
                any(Instant.class), any(Instant.class), any(), any(), any()))
                .thenReturn(List.of());

        User user2 = new User();
        user2.setId(UUID.randomUUID());
        User user3 = new User();
        user3.setId(UUID.randomUUID());

        // Contributor 1 has an odd-minute busy block 09:17 - 10:43 Asia/Colombo
        UserBusySlot oddSlot = new UserBusySlot();
        oddSlot.setId(UUID.randomUUID());
        oddSlot.setUser(actor);
        oddSlot.setDayOfWeek((short) 5);
        oddSlot.setStartTime(LocalTime.of(9, 17));
        oddSlot.setEndTime(LocalTime.of(10, 43));
        oddSlot.setZoneId("Asia/Colombo");
        oddSlot.setActive(true);

        // Contributors 2 and 3 overlap within the busy window (09:30 - 10:30)
        UserBusySlot slot2 = new UserBusySlot();
        slot2.setId(UUID.randomUUID());
        slot2.setUser(user2);
        slot2.setDayOfWeek((short) 5);
        slot2.setStartTime(LocalTime.of(9, 30));
        slot2.setEndTime(LocalTime.of(10, 30));
        slot2.setZoneId("Asia/Colombo");
        slot2.setActive(true);

        UserBusySlot slot3 = new UserBusySlot();
        slot3.setId(UUID.randomUUID());
        slot3.setUser(user3);
        slot3.setDayOfWeek((short) 5);
        slot3.setStartTime(LocalTime.of(9, 30));
        slot3.setEndTime(LocalTime.of(10, 30));
        slot3.setZoneId("Asia/Colombo");
        slot3.setActive(true);

        when(userBusySlotRepository.findActiveSlotsForBatch(batch.getId()))
                .thenReturn(List.of(oddSlot, slot2, slot3));

        SlotMatchRequestDto req = new SlotMatchRequestDto();
        req.setFrom(Instant.parse("2026-11-20T02:30:00Z")); // 08:00 +05:30
        req.setTo(Instant.parse("2026-11-20T07:30:00Z"));   // 13:00 +05:30
        req.setMinDurationMinutes(15);
        req.setZoneId("Asia/Colombo");

        SlotMatchResponseDto res = slotMatcherService.searchFreeSlots(req, "member24@campuscore.edu");

        // Expected 15-min quantized free slots in Asia/Colombo: 08:00-09:15 (02:30-03:45Z) and 10:45-13:00 (05:15-07:30Z)
        // Exact odd boundaries 09:17 and 10:43 are never exposed.
        assertEquals(2, res.freeSlots().size());
        assertEquals(Instant.parse("2026-11-20T02:30:00Z"), res.freeSlots().get(0).startTime());
        assertEquals(Instant.parse("2026-11-20T03:45:00Z"), res.freeSlots().get(0).endTime());
        assertEquals(75L, res.freeSlots().get(0).durationMinutes());
        assertEquals(Instant.parse("2026-11-20T05:15:00Z"), res.freeSlots().get(1).startTime());
        assertEquals(Instant.parse("2026-11-20T07:30:00Z"), res.freeSlots().get(1).endTime());
        assertEquals(135L, res.freeSlots().get(1).durationMinutes());

        java.time.ZoneId colombo = java.time.ZoneId.of("Asia/Colombo");
        for (var free : res.freeSlots()) {
            int startMin = free.startTime().atZone(colombo).getMinute();
            int endMin = free.endTime().atZone(colombo).getMinute();
            org.junit.jupiter.api.Assertions.assertTrue(startMin % 15 == 0);
            org.junit.jupiter.api.Assertions.assertTrue(endMin % 15 == 0);
        }
    }

    @Test
    void searchFreeSlots_springForwardDstWeeklyExpansionPreservesValidPortionAndContributorCount() {
        // Sunday 2027-03-14 in America/New_York: clocks spring forward 02:00 -> 03:00 EDT (07:00Z).
        // Window: 2027-03-14 06:00Z (01:00 EST) to 2027-03-14 08:30Z (04:30 EDT).
        when(userRepository.findWithOrganizationByEmailIgnoreCase("member24@campuscore.edu"))
                .thenReturn(Optional.of(actor));
        when(slotMatcherConsentRepository.countConsentedParticipantsInBatch(batch.getId())).thenReturn(3L);
        when(calendarEventRepository.findEventsAffectingBatchInRange(
                any(Instant.class), any(Instant.class), any(), any(), any()))
                .thenReturn(List.of());

        User user2 = new User();
        user2.setId(UUID.randomUUID());
        User user3 = new User();
        user3.setId(UUID.randomUUID());

        // Slot 1 spans the DST gap: 02:45 - 03:15 -> valid portion 03:00-03:15 EDT (07:00-07:15Z) must be preserved
        UserBusySlot gapSlot = new UserBusySlot();
        gapSlot.setId(UUID.randomUUID());
        gapSlot.setUser(actor);
        gapSlot.setDayOfWeek((short) 7); // Sunday
        gapSlot.setStartTime(LocalTime.of(2, 45));
        gapSlot.setEndTime(LocalTime.of(3, 15));
        gapSlot.setZoneId("America/New_York");
        gapSlot.setActive(true);

        UserBusySlot slot2 = new UserBusySlot();
        slot2.setId(UUID.randomUUID());
        slot2.setUser(user2);
        slot2.setDayOfWeek((short) 7);
        slot2.setStartTime(LocalTime.of(3, 15));
        slot2.setEndTime(LocalTime.of(3, 45));
        slot2.setZoneId("America/New_York");
        slot2.setActive(true);

        UserBusySlot slot3 = new UserBusySlot();
        slot3.setId(UUID.randomUUID());
        slot3.setUser(user3);
        slot3.setDayOfWeek((short) 7);
        slot3.setStartTime(LocalTime.of(3, 30));
        slot3.setEndTime(LocalTime.of(4, 0));
        slot3.setZoneId("America/New_York");
        slot3.setActive(true);

        when(userBusySlotRepository.findActiveSlotsForBatch(batch.getId()))
                .thenReturn(List.of(gapSlot, slot2, slot3));

        SlotMatchRequestDto req = new SlotMatchRequestDto();
        req.setFrom(Instant.parse("2027-03-14T06:00:00Z"));
        req.setTo(Instant.parse("2027-03-14T08:30:00Z"));
        req.setMinDurationMinutes(15);
        req.setZoneId("America/New_York");

        SlotMatchResponseDto res = slotMatcherService.searchFreeSlots(req, "member24@campuscore.edu");
        // All 3 contributors overlapped (including gapSlot's 07:00-07:15Z portion), so busy is 07:00-08:00Z.
        // Free gaps: 06:00-07:00Z (60m) and 08:00-08:30Z (30m).
        assertEquals(2, res.freeSlots().size());
        assertEquals(Instant.parse("2027-03-14T06:00:00Z"), res.freeSlots().get(0).startTime());
        assertEquals(Instant.parse("2027-03-14T07:00:00Z"), res.freeSlots().get(0).endTime());
        assertEquals(Instant.parse("2027-03-14T08:00:00Z"), res.freeSlots().get(1).startTime());
        assertEquals(Instant.parse("2027-03-14T08:30:00Z"), res.freeSlots().get(1).endTime());
    }

    @Test
    void searchFreeSlots_defaultsTo30WhenOmitted_acceptsPresets_andRejectsOver1440OrNegative() {
        when(userRepository.findWithOrganizationByEmailIgnoreCase("member24@campuscore.edu"))
                .thenReturn(Optional.of(actor));

        for (int bad : List.of(-5, 0, 14, 1441)) {
            SlotMatchRequestDto badReq = new SlotMatchRequestDto();
            badReq.setFrom(Instant.parse("2026-11-20T03:30:00Z"));
            badReq.setTo(Instant.parse("2026-11-20T07:30:00Z"));
            badReq.setMinDurationMinutes(bad);
            assertThrows(CalendarValidationException.class,
                    () -> slotMatcherService.searchFreeSlots(badReq, "member24@campuscore.edu"));
        }

        when(slotMatcherConsentRepository.countConsentedParticipantsInBatch(batch.getId())).thenReturn(3L);
        when(calendarEventRepository.findEventsAffectingBatchInRange(
                any(Instant.class), any(Instant.class), any(), any(), any()))
                .thenReturn(List.of());

        User u2 = new User();
        u2.setId(UUID.randomUUID());
        User u3 = new User();
        u3.setId(UUID.randomUUID());

        UserBusySlot s1 = new UserBusySlot();
        s1.setId(UUID.randomUUID());
        s1.setUser(actor);
        s1.setDayOfWeek((short) 5);
        s1.setStartTime(LocalTime.of(9, 0));
        s1.setEndTime(LocalTime.of(9, 30));
        s1.setZoneId("Asia/Colombo");
        s1.setActive(true);

        UserBusySlot s2 = new UserBusySlot();
        s2.setId(UUID.randomUUID());
        s2.setUser(u2);
        s2.setDayOfWeek((short) 5);
        s2.setStartTime(LocalTime.of(9, 0));
        s2.setEndTime(LocalTime.of(9, 30));
        s2.setZoneId("Asia/Colombo");
        s2.setActive(true);

        UserBusySlot s3 = new UserBusySlot();
        s3.setId(UUID.randomUUID());
        s3.setUser(u3);
        s3.setDayOfWeek((short) 5);
        s3.setStartTime(LocalTime.of(9, 0));
        s3.setEndTime(LocalTime.of(9, 30));
        s3.setZoneId("Asia/Colombo");
        s3.setActive(true);

        when(userBusySlotRepository.findActiveSlotsForBatch(batch.getId()))
                .thenReturn(List.of(s1, s2, s3));

        // Omitted minDurationMinutes (explicitly null) defaults to 30
        SlotMatchRequestDto defaultReq = new SlotMatchRequestDto();
        defaultReq.setFrom(Instant.parse("2026-11-20T03:30:00Z"));
        defaultReq.setTo(Instant.parse("2026-11-20T07:30:00Z"));
        defaultReq.setMinDurationMinutes(null);
        defaultReq.setZoneId("Asia/Colombo");
        SlotMatchResponseDto defaultRes = slotMatcherService.searchFreeSlots(defaultReq, "member24@campuscore.edu");
        assertEquals(30, defaultRes.minDurationMinutes());

        // Presets 15, 30, 45, 60, 90, 120 and custom values 29, 31 are all accepted
        for (int valid : List.of(15, 29, 30, 31, 45, 60, 90, 120)) {
            SlotMatchRequestDto okReq = new SlotMatchRequestDto();
            okReq.setFrom(Instant.parse("2026-11-20T03:30:00Z"));
            okReq.setTo(Instant.parse("2026-11-20T07:30:00Z"));
            okReq.setMinDurationMinutes(valid);
            okReq.setZoneId("Asia/Colombo");
            SlotMatchResponseDto okRes = slotMatcherService.searchFreeSlots(okReq, "member24@campuscore.edu");
            assertEquals(valid, okRes.minDurationMinutes());
            assertEquals(1, okRes.freeSlots().size());
        }
    }

    @Test
    void slotMatchRequestDto_rejectsMalformedMinDurationWithoutSilentCoercion() throws Exception {
        ObjectMapper mapper = new ObjectMapper().registerModule(new JavaTimeModule());

        for (String badJson : List.of(
                "{\"from\":\"2026-11-20T03:30:00Z\",\"to\":\"2026-11-20T07:30:00Z\",\"minDurationMinutes\":\"\"}",
                "{\"from\":\"2026-11-20T03:30:00Z\",\"to\":\"2026-11-20T07:30:00Z\",\"minDurationMinutes\":30.75}",
                "{\"from\":\"2026-11-20T03:30:00Z\",\"to\":\"2026-11-20T07:30:00Z\",\"minDurationMinutes\":\"abc\"}",
                "{\"from\":\"2026-11-20T03:30:00Z\",\"to\":\"2026-11-20T07:30:00Z\",\"minDurationMinutes\":\"30\"}",
                "{\"from\":\"2026-11-20T03:30:00Z\",\"to\":\"2026-11-20T07:30:00Z\",\"minDurationMinutes\":true}"
        )) {
            assertThrows(InvalidFormatException.class, () -> mapper.readValue(badJson, SlotMatchRequestDto.class));
        }

        SlotMatchRequestDto omitted = mapper.readValue(
                "{\"from\":\"2026-11-20T03:30:00Z\",\"to\":\"2026-11-20T07:30:00Z\"}",
                SlotMatchRequestDto.class);
        assertEquals(30, omitted.getMinDurationMinutes());

        SlotMatchRequestDto maxBound = mapper.readValue(
                "{\"from\":\"2026-11-20T03:30:00Z\",\"to\":\"2026-11-22T03:30:00Z\",\"minDurationMinutes\":1440}",
                SlotMatchRequestDto.class);
        assertEquals(1440, maxBound.getMinDurationMinutes());
    }

    @Test
    void consentLifecycle_defaultsToFalse_enablesOptIn_andAllowsWithdrawal() {
        when(userRepository.findWithOrganizationByEmailIgnoreCase("member24@campuscore.edu"))
                .thenReturn(Optional.of(actor));
        when(slotMatcherConsentRepository.findByUserId(actor.getId()))
                .thenReturn(Optional.empty());

        SlotMatcherConsentDto initial = slotMatcherService.getMyConsent("member24@campuscore.edu");
        assertFalse(initial.consented());

        when(slotMatcherConsentRepository.upsertConsent(actor.getId(), true))
                .thenReturn("2026-12-26T10:00:00.123456Z");
        when(slotMatcherConsentRepository.upsertConsent(actor.getId(), false))
                .thenReturn("2026-12-26T10:05:00.654321Z");

        SlotMatcherConsentDto optedIn = slotMatcherService.updateMyConsent(true, "member24@campuscore.edu");
        assertTrue(optedIn.consented());
        assertEquals(Instant.parse("2026-12-26T10:00:00.123456Z"), optedIn.updatedAt());

        SlotMatcherConsentDto withdrawn = slotMatcherService.updateMyConsent(false, "member24@campuscore.edu");
        assertFalse(withdrawn.consented());
        assertEquals(Instant.parse("2026-12-26T10:05:00.654321Z"), withdrawn.updatedAt());
    }

    @Test
    void slotMatcherConsentRequestDto_rejectsMalformedNonBooleanValuesWithoutCoercion() throws Exception {
        ObjectMapper mapper = new ObjectMapper();

        for (String badJson : List.of(
                "{\"consented\":\"true\"}",
                "{\"consented\":\"false\"}",
                "{\"consented\":\"\"}",
                "{\"consented\":1}",
                "{\"consented\":0}",
                "{\"consented\":[]}",
                "{\"consented\":{}}"
        )) {
            assertThrows(InvalidFormatException.class,
                    () -> mapper.readValue(badJson, SlotMatcherConsentRequestDto.class));
        }

        SlotMatcherConsentRequestDto trueReq = mapper.readValue(
                "{\"consented\":true}", SlotMatcherConsentRequestDto.class);
        assertTrue(trueReq.getConsented());

        SlotMatcherConsentRequestDto falseReq = mapper.readValue(
                "{\"consented\":false}", SlotMatcherConsentRequestDto.class);
        assertFalse(falseReq.getConsented());
    }

    @Test
    void searchFreeSlots_whenNoCommonFreeWindowExists_returnsEmptyWithClearStatusNote() {
        when(userRepository.findWithOrganizationByEmailIgnoreCase("member24@campuscore.edu"))
                .thenReturn(Optional.of(actor));
        when(slotMatcherConsentRepository.countConsentedParticipantsInBatch(batch.getId())).thenReturn(3L);
        when(calendarEventRepository.findEventsAffectingBatchInRange(
                any(Instant.class), any(Instant.class), any(), any(), any()))
                .thenReturn(List.of());

        UserBusySlot fullBlock = new UserBusySlot();
        fullBlock.setId(UUID.randomUUID());
        fullBlock.setUser(actor);
        fullBlock.setDayOfWeek((short) 5);
        fullBlock.setStartTime(LocalTime.of(9, 0));
        fullBlock.setEndTime(LocalTime.of(13, 0));
        fullBlock.setZoneId("Asia/Colombo");
        fullBlock.setActive(true);

        when(userBusySlotRepository.findActiveSlotsForBatch(batch.getId()))
                .thenReturn(List.of(fullBlock));

        SlotMatchRequestDto req = new SlotMatchRequestDto();
        req.setFrom(Instant.parse("2026-11-20T03:30:00Z"));
        req.setTo(Instant.parse("2026-11-20T07:30:00Z"));
        req.setMinDurationMinutes(30);
        req.setZoneId("Asia/Colombo");

        SlotMatchResponseDto res = slotMatcherService.searchFreeSlots(req, "member24@campuscore.edu");
        assertEquals(3L, res.participantCount());
        assertEquals(0, res.freeSlots().size());
        assertEquals("No common free slots meeting the minimum duration in this window.", res.statusNote());
    }
}