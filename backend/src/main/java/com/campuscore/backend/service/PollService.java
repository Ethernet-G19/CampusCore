package com.campuscore.backend.service;

import com.campuscore.backend.dto.PollRequestDto;
import com.campuscore.backend.dto.PollResultsDto;
import com.campuscore.backend.entity.Notice;
import com.campuscore.backend.entity.Poll;
import com.campuscore.backend.entity.PollOption;
import com.campuscore.backend.entity.PollVote;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.exception.DuplicateResourceException;
import com.campuscore.backend.exception.InvalidOperationException;
import com.campuscore.backend.exception.NoticeValidationException;
import com.campuscore.backend.exception.ResourceNotFoundException;
import com.campuscore.backend.repository.PollOptionRepository;
import com.campuscore.backend.repository.PollRepository;
import com.campuscore.backend.repository.PollVoteRepository;
import com.campuscore.backend.repository.UserRepository;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * Creating, voting in, closing and reading polls. A poll inherits its notice's audience:
 * anyone who cannot see the notice gets 404, so the poll's existence is never revealed.
 * Results are counts and percentages only; voter identity is never returned.
 *
 * vote and close lock the poll row (SELECT ... FOR UPDATE) so a vote can never be saved
 * after close has returned its final total.
 */
@Service
@Transactional
public class PollService {

    private static final int MIN_OPTIONS = 2;
    private static final int MAX_OPTIONS = 10;
    private static final int MAX_QUESTION_LENGTH = 500;
    private static final int MAX_OPTION_LENGTH = 255;

    private final PollRepository pollRepository;
    private final PollOptionRepository pollOptionRepository;
    private final PollVoteRepository pollVoteRepository;
    private final UserRepository userRepository;

    public PollService(PollRepository pollRepository, PollOptionRepository pollOptionRepository,
                       PollVoteRepository pollVoteRepository, UserRepository userRepository) {
        this.pollRepository = pollRepository;
        this.pollOptionRepository = pollOptionRepository;
        this.pollVoteRepository = pollVoteRepository;
        this.userRepository = userRepository;
    }

    public Poll createPoll(Notice notice, PollRequestDto request) {
        if (request == null) {
            throw new NoticeValidationException("Poll details are required");
        }
        String question = request.getQuestion() == null ? "" : request.getQuestion().trim();
        if (question.isEmpty()) {
            throw new NoticeValidationException("Poll question is required");
        }
        if (question.length() > MAX_QUESTION_LENGTH) {
            throw new NoticeValidationException("Poll question must be at most " + MAX_QUESTION_LENGTH + " characters");
        }
        Instant closesAt = request.getClosesAt();
        if (closesAt == null || !closesAt.isAfter(Instant.now())) {
            throw new NoticeValidationException("Poll deadline must be in the future");
        }
        List<String> rawOptions = request.getOptions();
        if (rawOptions == null || rawOptions.size() < MIN_OPTIONS || rawOptions.size() > MAX_OPTIONS) {
            throw new NoticeValidationException(
                    "A poll needs between " + MIN_OPTIONS + " and " + MAX_OPTIONS + " options");
        }
        List<String> options = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (String raw : rawOptions) {
            String text = raw == null ? "" : raw.trim();
            if (text.isEmpty()) {
                throw new NoticeValidationException("Poll options must not be blank");
            }
            if (text.length() > MAX_OPTION_LENGTH) {
                throw new NoticeValidationException("Poll options must be at most " + MAX_OPTION_LENGTH + " characters");
            }
            if (!seen.add(text.toLowerCase(Locale.ROOT))) {
                throw new NoticeValidationException("Poll options must be different from each other");
            }
            options.add(text);
        }

        Poll poll = pollRepository.save(new Poll(notice, question, closesAt));
        for (int i = 0; i < options.size(); i++) {
            pollOptionRepository.save(new PollOption(poll, options.get(i), (short) i));
        }
        return poll;
    }

    public PollResultsDto vote(UUID pollId, UUID optionId, String actorEmail) {
        User actor = loadActor(actorEmail);
        if (actor.getRole() == Role.SYSTEM_ADMIN) {
            throw new AccessDeniedException("System administrators cannot vote");
        }
        // Lock taken here; the open/closed check below runs while we hold it.
        Poll poll = loadVisiblePoll(pollId, actor, true);

        PollOption option = optionId == null ? null : pollOptionRepository.findById(optionId).orElse(null);
        if (option == null || option.getPoll() == null || !Objects.equals(option.getPoll().getId(), poll.getId())) {
            throw new NoticeValidationException("That option does not belong to this poll");
        }
        if (!poll.isOpenAt(Instant.now())) {
            throw new InvalidOperationException("This poll is closed");
        }
        if (pollVoteRepository.existsByPollIdAndUserId(poll.getId(), actor.getId())) {
            throw new DuplicateResourceException("You have already voted in this poll");
        }
        try {
            pollVoteRepository.saveAndFlush(new PollVote(poll, option, actor));
        } catch (DataIntegrityViolationException e) {
            throw new DuplicateResourceException("You have already voted in this poll");
        }
        return buildResults(poll, actor);
    }

    /**
     * Removes the poll of one notice with its options and votes, if the notice has a poll.
     * Takes the same row lock as vote and close, so a delete and a vote can never cross.
     * The caller deletes the notice row afterwards, in the same transaction.
     */
    public void deletePollOfNotice(UUID noticeId) {
        Poll found = pollRepository.findByNoticeId(noticeId).orElse(null);
        if (found == null) {
            return;
        }
        UUID pollId = found.getId();
        if (pollRepository.findByIdForUpdate(pollId).isEmpty()) {
            throw new ResourceNotFoundException("Notice not found");
        }
        pollVoteRepository.deleteVotesOfPoll(pollId);
        pollOptionRepository.deleteOptionsOfPoll(pollId);
        pollRepository.deletePollRow(pollId);
    }

    public PollResultsDto close(UUID pollId, String actorEmail) {
        User actor = loadActor(actorEmail);
        Poll poll = pollRepository.findByIdForUpdate(pollId)
                .orElseThrow(() -> new ResourceNotFoundException("Poll not found"));
        Notice notice = poll.getNotice();

        boolean allowed;
        if (actor.getRole() == Role.SYSTEM_ADMIN) {
            allowed = true;
        } else if (actor.getRole() == Role.FACULTY_ADMIN && sameFacultyAsNotice(actor, notice)) {
            allowed = true;
        } else if (!NoticeVisibility.isVisibleTo(actor, notice)) {
            throw new ResourceNotFoundException("Poll not found");
        } else {
            allowed = notice.getAuthor() != null && Objects.equals(notice.getAuthor().getId(), actor.getId());
        }
        if (!allowed) {
            throw new AccessDeniedException("You are not allowed to close this poll");
        }
        if (poll.getClosedAt() != null) {
            throw new InvalidOperationException("This poll is already closed");
        }
        poll.setClosedAt(Instant.now());
        pollRepository.save(poll);
        return buildResults(poll, actor);
    }

    @Transactional(readOnly = true)
    public PollResultsDto results(UUID pollId, String actorEmail) {
        User actor = loadActor(actorEmail);
        Poll poll = loadVisiblePoll(pollId, actor, false);
        return buildResults(poll, actor);
    }

    // ---------- helpers ----------

    private User loadActor(String email) {
        return userRepository.findWithOrganizationByEmailIgnoreCase(email)
                .orElseThrow(() -> new AccessDeniedException("User not found"));
    }

    private Poll loadVisiblePoll(UUID pollId, User actor, boolean forUpdate) {
        Poll poll = (forUpdate
                ? pollRepository.findByIdForUpdate(pollId)
                : pollRepository.findById(pollId))
                .orElseThrow(() -> new ResourceNotFoundException("Poll not found"));
        if (!NoticeVisibility.isVisibleTo(actor, poll.getNotice())) {
            throw new ResourceNotFoundException("Poll not found");
        }
        return poll;
    }

    private boolean sameFacultyAsNotice(User actor, Notice notice) {
        return actor.getFaculty() != null
                && notice.getFaculty() != null
                && Objects.equals(actor.getFaculty().getId(), notice.getFaculty().getId());
    }

    private PollResultsDto buildResults(Poll poll, User actor) {
        Map<UUID, Long> votesByOption = new HashMap<>();
        for (Object[] row : pollVoteRepository.countVotesByOption(poll.getId())) {
            votesByOption.put((UUID) row[0], ((Number) row[1]).longValue());
        }
        List<PollOption> options = pollOptionRepository.findByPollIdOrderBySortOrderAsc(poll.getId());
        long total = 0;
        for (PollOption option : options) {
            total += votesByOption.getOrDefault(option.getId(), 0L);
        }
        List<PollResultsDto.OptionResult> optionResults = new ArrayList<>();
        for (PollOption option : options) {
            long votes = votesByOption.getOrDefault(option.getId(), 0L);
            double percentage = total == 0 ? 0.0 : votes * 100.0 / total;
            optionResults.add(new PollResultsDto.OptionResult(option.getId(), option.getOptionText(), votes, percentage));
        }
        UUID myVote = pollVoteRepository.findByPollIdAndUserId(poll.getId(), actor.getId())
                .map(v -> v.getOption().getId())
                .orElse(null);
        return new PollResultsDto(
                poll.getId(),
                poll.getNotice().getId(),
                poll.getQuestion(),
                poll.getClosesAt(),
                poll.getClosedAt(),
                poll.isOpenAt(Instant.now()),
                total,
                myVote,
                optionResults);
    }
}