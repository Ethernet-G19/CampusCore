package com.campuscore.backend.service;

import com.campuscore.backend.dto.BusySlotRequestDto;
import com.campuscore.backend.dto.BusySlotResponseDto;
import com.campuscore.backend.dto.FreeSlotDto;
import com.campuscore.backend.dto.SlotMatchRequestDto;
import com.campuscore.backend.dto.SlotMatchResponseDto;
import com.campuscore.backend.dto.SlotMatcherConsentDto;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.CalendarEvent;
import com.campuscore.backend.entity.SlotMatcherConsent;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.entity.UserBusySlot;
import com.campuscore.backend.exception.CalendarValidationException;
import com.campuscore.backend.exception.ResourceNotFoundException;
import com.campuscore.backend.repository.CalendarEventRepository;
import com.campuscore.backend.repository.SlotMatcherConsentRepository;
import com.campuscore.backend.repository.UserBusySlotRepository;
import com.campuscore.backend.repository.UserRepository;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.DateTimeException;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.zone.ZoneOffsetTransition;
import java.time.zone.ZoneRules;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

@Service
@Transactional
public class SlotMatcherService {

    private static final String DEFAULT_ZONE = "Asia/Colombo";
    private static final ZoneId DISCLOSURE_GRID_ZONE = ZoneId.of(DEFAULT_ZONE);
    private static final int DISCLOSURE_GRID_MINUTES = 15;
    private static final long MAX_WINDOW_DAYS = 14L;
    private static final int MIN_DURATION_MINUTES = 15;
    private static final int DEFAULT_DURATION_MINUTES = 30;
    private static final int MAX_DURATION_MINUTES = 1440;
    private static final long MIN_PARTICIPANTS_FOR_PRIVACY = 3L;
    private static final String NO_COMMON_SLOTS_NOTE =
            "No common free slots meeting the minimum duration in this window.";

    private final UserBusySlotRepository userBusySlotRepository;
    private final SlotMatcherConsentRepository slotMatcherConsentRepository;
    private final CalendarEventRepository calendarEventRepository;
    private final UserRepository userRepository;

    public SlotMatcherService(
            UserBusySlotRepository userBusySlotRepository,
            SlotMatcherConsentRepository slotMatcherConsentRepository,
            CalendarEventRepository calendarEventRepository,
            UserRepository userRepository
    ) {
        this.userBusySlotRepository = userBusySlotRepository;
        this.slotMatcherConsentRepository = slotMatcherConsentRepository;
        this.calendarEventRepository = calendarEventRepository;
        this.userRepository = userRepository;
    }

    @Transactional(readOnly = true)
    public SlotMatcherConsentDto getMyConsent(String actorEmail) {
        User actor = loadActor(actorEmail);
        return slotMatcherConsentRepository.findByUserId(actor.getId())
                .map(c -> new SlotMatcherConsentDto(c.isConsented(), c.getUpdatedAt()))
                .orElse(new SlotMatcherConsentDto(false, null));
    }

    public SlotMatcherConsentDto updateMyConsent(boolean consented, String actorEmail) {
        User actor = loadActor(actorEmail);
        SlotMatcherConsent consent = slotMatcherConsentRepository.findByUserId(actor.getId())
                .orElseGet(() -> {
                    SlotMatcherConsent created = new SlotMatcherConsent();
                    created.setUser(actor);
                    return created;
                });
        consent.setConsented(consented);
        SlotMatcherConsent saved = slotMatcherConsentRepository.save(consent);
        return new SlotMatcherConsentDto(saved.isConsented(), saved.getUpdatedAt());
    }

    @Transactional(readOnly = true)
    public List<BusySlotResponseDto> getMySlots(String actorEmail) {
        User actor = loadActor(actorEmail);
        return userBusySlotRepository.findByUser_IdOrderByDayOfWeekAscStartTimeAsc(actor.getId())
                .stream()
                .map(BusySlotResponseDto::fromEntity)
                .toList();
    }

    public BusySlotResponseDto createMySlot(BusySlotRequestDto request, String actorEmail) {
        User actor = loadActor(actorEmail);
        if (!request.getEndTime().isAfter(request.getStartTime())) {
            throw new CalendarValidationException("Busy slot endTime must be after startTime.");
        }
        String zoneId = validateAndNormalizeZone(request.getZoneId());

        UserBusySlot slot = new UserBusySlot();
        slot.setUser(actor);
        slot.setDayOfWeek(request.getDayOfWeek());
        slot.setStartTime(request.getStartTime());
        slot.setEndTime(request.getEndTime());
        slot.setZoneId(zoneId);
        slot.setActive(request.getIsActive() == null || request.getIsActive());

        return BusySlotResponseDto.fromEntity(userBusySlotRepository.save(slot));
    }

    public void deleteMySlot(UUID slotId, String actorEmail) {
        User actor = loadActor(actorEmail);
        UserBusySlot slot = userBusySlotRepository.findByIdAndUser_Id(slotId, actor.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Busy slot not found with ID: " + slotId));
        userBusySlotRepository.delete(slot);
    }

    @Transactional(readOnly = true)
    public SlotMatchResponseDto searchFreeSlots(SlotMatchRequestDto request, String actorEmail) {
        User actor = loadActor(actorEmail);
        Batch actorBatch = actor.getBatch();
        if (actorBatch == null) {
            throw new AccessDeniedException("You must belong to an assigned batch to use the slot matcher.");
        }

        if (request.getBatchId() != null && !request.getBatchId().equals(actorBatch.getId())) {
            throw new AccessDeniedException("Cross-batch slot matching is not permitted.");
        }

        Instant from = request.getFrom();
        Instant to = request.getTo();
        if (from == null || to == null || !to.isAfter(from)) {
            throw new CalendarValidationException("Search window 'to' must be after 'from'.");
        }

        Duration windowSpan = Duration.between(from, to);
        if (windowSpan.compareTo(Duration.ofDays(MAX_WINDOW_DAYS)) > 0) {
            throw new CalendarValidationException("Search window cannot exceed 14 days.");
        }

        int minMinutes = request.getMinDurationMinutes() != null
                ? request.getMinDurationMinutes()
                : DEFAULT_DURATION_MINUTES;
        if (minMinutes < MIN_DURATION_MINUTES) {
            throw new CalendarValidationException("Minimum meeting duration must be at least 15 minutes.");
        }
        if (minMinutes > MAX_DURATION_MINUTES) {
            throw new CalendarValidationException("Minimum meeting duration must not exceed 1440 minutes.");
        }

        ZoneId targetZone = parseZone(request.getZoneId());
        UUID batchId = actorBatch.getId();
        UUID degreeId = actorBatch.getDegree() != null ? actorBatch.getDegree().getId() : null;
        UUID facultyId = (actorBatch.getDegree() != null && actorBatch.getDegree().getFaculty() != null)
                ? actorBatch.getDegree().getFaculty().getId()
                : null;

        long participantCount = slotMatcherConsentRepository.countConsentedParticipantsInBatch(batchId);
        if (participantCount <= 0) {
            return new SlotMatchResponseDto(
                    batchId,
                    from,
                    to,
                    targetZone.getId(),
                    minMinutes,
                    0L,
                    "No consenting batch participants found for slot matching.",
                    List.of()
            );
        }
        if (participantCount < MIN_PARTICIPANTS_FOR_PRIVACY) {
            return new SlotMatchResponseDto(
                    batchId,
                    from,
                    to,
                    targetZone.getId(),
                    minMinutes,
                    participantCount,
                    "Results suppressed for privacy: at least 3 consenting batch members are required.",
                    List.of()
            );
        }

        List<TimeInterval> busyIntervals = new ArrayList<>();

        // 1. Expand scoped calendar events overlapping [from, to)
        List<CalendarEvent> events = calendarEventRepository.findEventsAffectingBatchInRange(
                from, to, facultyId, degreeId, batchId
        );
        for (CalendarEvent event : events) {
            Instant clippedStart = event.getStartTime().isAfter(from) ? event.getStartTime() : from;
            Instant clippedEnd = event.getEndTime().isBefore(to) ? event.getEndTime() : to;
            if (clippedEnd.isAfter(clippedStart)) {
                busyIntervals.add(new TimeInterval(clippedStart, clippedEnd));
            }
        }

        // 2. Expand active weekly busy slots in each slot's own timezone across [from, to).
        // Privacy eligibility is enforced strictly at the cohort level (participantCount >= 3 and
        // contributorCount >= 3) above so narrow-window queries cannot infer individual availability.
        List<UserBusySlot> batchSlots = userBusySlotRepository.findActiveSlotsForBatch(batchId);
        for (UserBusySlot slot : batchSlots) {
            if (slot.getDayOfWeek() == null) {
                continue;
            }
            ZoneId slotZone = parseZone(slot.getZoneId());
            LocalDate slotStartDate = from.atZone(slotZone).toLocalDate();
            LocalDate slotEndDate = to.atZone(slotZone).toLocalDate();

            for (LocalDate date = slotStartDate; !date.isAfter(slotEndDate); date = date.plusDays(1)) {
                if (slot.getDayOfWeek() == date.getDayOfWeek().getValue()) {
                    Instant slotStart = resolveWeeklySlotBoundary(date, slot.getStartTime(), slotZone, false);
                    Instant slotEnd = resolveWeeklySlotBoundary(date, slot.getEndTime(), slotZone, true);

                    if (!slotEnd.isAfter(slotStart)) {
                        continue;
                    }

                    Instant clippedStart = slotStart.isAfter(from) ? slotStart : from;
                    Instant clippedEnd = slotEnd.isBefore(to) ? slotEnd : to;
                    if (clippedEnd.isAfter(clippedStart)) {
                        busyIntervals.add(new TimeInterval(clippedStart, clippedEnd));
                    }
                }
            }
        }

        // 3. Merge overlapping and touching busy intervals
        List<TimeInterval> mergedBusy = mergeIntervals(busyIntervals);

        // 4. Compute free gaps inside [from, to) and filter by minimum duration
        List<FreeSlotDto> freeSlots = new ArrayList<>();
        Duration minDuration = Duration.ofMinutes(minMinutes);
        Instant cursor = from;

        for (TimeInterval busy : mergedBusy) {
            if (busy.start().isAfter(cursor)) {
                addIfSufficient(freeSlots, cursor, busy.start(), minDuration);
            }
            if (busy.end().isAfter(cursor)) {
                cursor = busy.end();
            }
        }
        if (to.isAfter(cursor)) {
            addIfSufficient(freeSlots, cursor, to, minDuration);
        }

        String statusNote = freeSlots.isEmpty()
                ? NO_COMMON_SLOTS_NOTE
                : "Aggregated common free windows across active batch participants.";

        return new SlotMatchResponseDto(
                batchId,
                from,
                to,
                targetZone.getId(),
                minMinutes,
                participantCount,
                statusNote,
                freeSlots
        );
    }

    private void addIfSufficient(List<FreeSlotDto> target, Instant start, Instant end, Duration minDuration) {
        Instant snappedStart = ceilToDisclosureGrid(start);
        Instant snappedEnd = floorToDisclosureGrid(end);
        if (!snappedEnd.isAfter(snappedStart)) {
            return;
        }
        Duration duration = Duration.between(snappedStart, snappedEnd);
        if (!duration.minus(minDuration).isNegative()) {
            target.add(new FreeSlotDto(snappedStart, snappedEnd, duration.toMinutes()));
        }
    }

    private Instant resolveWeeklySlotBoundary(LocalDate date, LocalTime time, ZoneId zone, boolean isEnd) {
        LocalDateTime ldt = LocalDateTime.of(date, time);
        ZoneRules rules = zone.getRules();
        ZoneOffsetTransition transition = rules.getTransition(ldt);
        if (transition != null && transition.isGap()) {
            return transition.getInstant();
        }
        ZonedDateTime zdt = ZonedDateTime.of(ldt, zone);
        if (isEnd && transition != null && transition.isOverlap()) {
            zdt = zdt.withLaterOffsetAtOverlap();
        }
        return zdt.toInstant();
    }

    private Instant ceilToDisclosureGrid(Instant instant) {
        ZonedDateTime zdt = instant.atZone(DISCLOSURE_GRID_ZONE);
        int flooredMinute = (zdt.getMinute() / DISCLOSURE_GRID_MINUTES) * DISCLOSURE_GRID_MINUTES;
        ZonedDateTime floored = zdt.withMinute(flooredMinute).withSecond(0).withNano(0);
        if (floored.toInstant().equals(instant)) {
            return instant;
        }
        return floored.plusMinutes(DISCLOSURE_GRID_MINUTES).toInstant();
    }

    private Instant floorToDisclosureGrid(Instant instant) {
        ZonedDateTime zdt = instant.atZone(DISCLOSURE_GRID_ZONE);
        int flooredMinute = (zdt.getMinute() / DISCLOSURE_GRID_MINUTES) * DISCLOSURE_GRID_MINUTES;
        return zdt.withMinute(flooredMinute).withSecond(0).withNano(0).toInstant();
    }

    private List<TimeInterval> mergeIntervals(List<TimeInterval> intervals) {
        if (intervals.isEmpty()) {
            return List.of();
        }
        List<TimeInterval> sorted = new ArrayList<>(intervals);
        sorted.sort(Comparator.comparing(TimeInterval::start).thenComparing(TimeInterval::end));

        List<TimeInterval> merged = new ArrayList<>();
        TimeInterval current = sorted.get(0);

        for (int i = 1; i < sorted.size(); i++) {
            TimeInterval next = sorted.get(i);
            // Merge overlapping or directly touching intervals (next.start <= current.end)
            if (!next.start().isAfter(current.end())) {
                Instant newEnd = next.end().isAfter(current.end()) ? next.end() : current.end();
                current = new TimeInterval(current.start(), newEnd);
            } else {
                merged.add(current);
                current = next;
            }
        }
        merged.add(current);
        return merged;
    }

    private User loadActor(String email) {
        return userRepository.findWithOrganizationByEmailIgnoreCase(email)
                .orElseThrow(() -> new AccessDeniedException("Authenticated account was not found."));
    }

    private String validateAndNormalizeZone(String rawZone) {
        return parseZone(rawZone).getId();
    }

    private ZoneId parseZone(String rawZone) {
        if (rawZone == null || rawZone.isBlank()) {
            return ZoneId.of(DEFAULT_ZONE);
        }
        try {
            return ZoneId.of(rawZone.trim());
        } catch (DateTimeException ex) {
            throw new CalendarValidationException("Invalid timezone identifier: " + rawZone.trim());
        }
    }

    private record TimeInterval(Instant start, Instant end) {
    }
}