package com.campuscore.backend.service;

import com.campuscore.backend.dto.SlotMatchRequestDto;
import com.campuscore.backend.dto.SlotMatchResponseDto;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.entity.UserBusySlot;
import com.campuscore.backend.exception.CalendarValidationException;
import com.campuscore.backend.repository.CalendarEventRepository;
import com.campuscore.backend.repository.UserBusySlotRepository;
import com.campuscore.backend.repository.UserRepository;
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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SlotMatcherServiceTest {

    @Mock
    private UserBusySlotRepository userBusySlotRepository;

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
        when(userBusySlotRepository.countActiveParticipantsInBatch(batch.getId())).thenReturn(4L);
        when(userBusySlotRepository.countActiveContributorsInBatch(batch.getId())).thenReturn(4L);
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
    void searchFreeSlots_rejectsDurationUnder30Minutes() {
        when(userRepository.findWithOrganizationByEmailIgnoreCase("member24@campuscore.edu"))
                .thenReturn(Optional.of(actor));

        SlotMatchRequestDto req = new SlotMatchRequestDto();
        req.setFrom(Instant.parse("2026-11-19T04:00:00Z"));
        req.setTo(Instant.parse("2026-11-19T06:00:00Z"));
        req.setMinDurationMinutes(20);

        assertThrows(CalendarValidationException.class,
                () -> slotMatcherService.searchFreeSlots(req, "member24@campuscore.edu"));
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
        when(userBusySlotRepository.countActiveParticipantsInBatch(batch.getId())).thenReturn(2L);

        SlotMatchRequestDto req = new SlotMatchRequestDto();
        req.setFrom(Instant.parse("2026-11-20T03:30:00Z"));
        req.setTo(Instant.parse("2026-11-20T07:30:00Z"));
        req.setMinDurationMinutes(30);

        SlotMatchResponseDto res = slotMatcherService.searchFreeSlots(req, "member24@campuscore.edu");
        assertEquals(2L, res.participantCount());
        assertEquals(0, res.freeSlots().size());
    }

    @Test
    void searchFreeSlots_whenSparseContributors_suppressesResultsForPrivacy() {
        when(userRepository.findWithOrganizationByEmailIgnoreCase("member24@campuscore.edu"))
                .thenReturn(Optional.of(actor));
        when(userBusySlotRepository.countActiveParticipantsInBatch(batch.getId())).thenReturn(10L);
        when(userBusySlotRepository.countActiveContributorsInBatch(batch.getId())).thenReturn(1L);

        SlotMatchRequestDto req = new SlotMatchRequestDto();
        req.setFrom(Instant.parse("2026-11-20T03:30:00Z"));
        req.setTo(Instant.parse("2026-11-20T07:30:00Z"));
        req.setMinDurationMinutes(30);

        SlotMatchResponseDto res = slotMatcherService.searchFreeSlots(req, "member24@campuscore.edu");
        assertEquals(10L, res.participantCount());
        assertEquals(0, res.freeSlots().size());
    }

    @Test
    void searchFreeSlots_crossTimezoneWeeklyRecurrenceAcrossMidnight() {
        // Window: Saturday Nov 21, 2026 00:00 to 06:00 Asia/Colombo (Friday Nov 20 18:30 to Saturday Nov 21 00:30 UTC)
        // In America/New_York (EST, UTC-5), Friday Nov 20 13:30 to 19:30 -> dayOfWeek = 5 (Friday)
        when(userRepository.findWithOrganizationByEmailIgnoreCase("member24@campuscore.edu"))
                .thenReturn(Optional.of(actor));
        when(userBusySlotRepository.countActiveParticipantsInBatch(batch.getId())).thenReturn(5L);
        when(userBusySlotRepository.countActiveContributorsInBatch(batch.getId())).thenReturn(5L);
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
    void searchFreeSlots_whenThreeBatchContributorsExistOverallButFewerThanThreeOverlapWindow_suppressesResults() {
        when(userRepository.findWithOrganizationByEmailIgnoreCase("member24@campuscore.edu"))
                .thenReturn(Optional.of(actor));
        when(userBusySlotRepository.countActiveParticipantsInBatch(batch.getId())).thenReturn(10L);
        when(userBusySlotRepository.countActiveContributorsInBatch(batch.getId())).thenReturn(3L);
        when(calendarEventRepository.findEventsAffectingBatchInRange(
                any(Instant.class), any(Instant.class), any(), any(), any()))
                .thenReturn(List.of());

        User user2 = new User();
        user2.setId(UUID.randomUUID());
        User user3 = new User();
        user3.setId(UUID.randomUUID());

        // Only actor overlaps Friday Nov 20; user2 and user3 only have Tuesday slots.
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
        assertEquals(0, res.freeSlots().size());
        org.junit.jupiter.api.Assertions.assertTrue(res.statusNote().contains("overlapping busy blocks"));
    }

    @Test
    void searchFreeSlots_quantizesOddMinuteBusyBlockToFixed30MinuteGridInAsiaColombo() {
        // Window: Friday Nov 20, 2026 08:00 to 13:00 Asia/Colombo (02:30 to 07:30 UTC)
        when(userRepository.findWithOrganizationByEmailIgnoreCase("member24@campuscore.edu"))
                .thenReturn(Optional.of(actor));
        when(userBusySlotRepository.countActiveParticipantsInBatch(batch.getId())).thenReturn(5L);
        when(userBusySlotRepository.countActiveContributorsInBatch(batch.getId())).thenReturn(3L);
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
        req.setMinDurationMinutes(30);
        req.setZoneId("Asia/Colombo");

        SlotMatchResponseDto res = slotMatcherService.searchFreeSlots(req, "member24@campuscore.edu");

        // Expected quantized free slots in Asia/Colombo: 08:00-09:00 (02:30-03:30Z) and 11:00-13:00 (05:30-07:30Z)
        // Exact odd boundaries 09:17 and 10:43 are never exposed.
        assertEquals(2, res.freeSlots().size());
        assertEquals(Instant.parse("2026-11-20T02:30:00Z"), res.freeSlots().get(0).startTime());
        assertEquals(Instant.parse("2026-11-20T03:30:00Z"), res.freeSlots().get(0).endTime());
        assertEquals(60L, res.freeSlots().get(0).durationMinutes());
        assertEquals(Instant.parse("2026-11-20T05:30:00Z"), res.freeSlots().get(1).startTime());
        assertEquals(Instant.parse("2026-11-20T07:30:00Z"), res.freeSlots().get(1).endTime());
        assertEquals(120L, res.freeSlots().get(1).durationMinutes());

        java.time.ZoneId colombo = java.time.ZoneId.of("Asia/Colombo");
        for (var free : res.freeSlots()) {
            int startMin = free.startTime().atZone(colombo).getMinute();
            int endMin = free.endTime().atZone(colombo).getMinute();
            org.junit.jupiter.api.Assertions.assertTrue(startMin == 0 || startMin == 30);
            org.junit.jupiter.api.Assertions.assertTrue(endMin == 0 || endMin == 30);
        }
    }
}