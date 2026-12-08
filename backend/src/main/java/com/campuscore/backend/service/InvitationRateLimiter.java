package com.campuscore.backend.service;

import com.campuscore.backend.config.MagicLinkProperties;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Thread-safe sliding-window rate limiter for per-actor magic-link invitation dispatch.
 */
@Component
public class InvitationRateLimiter {

    private final MagicLinkProperties properties;
    private final Clock clock;
    private final Map<String, Deque<Instant>> actorWindows = new ConcurrentHashMap<>();

    @Autowired
    public InvitationRateLimiter(MagicLinkProperties properties) {
        this(properties, Clock.systemUTC());
    }

    public InvitationRateLimiter(MagicLinkProperties properties, Clock clock) {
        this.properties = properties;
        this.clock = clock;
    }

    /**
     * Returns the number of invitations currently remaining in the actor's active window.
     */
    public int remainingQuota(String actorEmail) {
        String key = normalizeActor(actorEmail);
        Deque<Instant> window = actorWindows.computeIfAbsent(key, ignored -> new ArrayDeque<>());
        synchronized (window) {
            pruneExpired(window, clock.instant());
            return Math.max(0, maxInvitations() - window.size());
        }
    }

    /**
     * Attempts to consume one invitation slot for the given actor.
     *
     * @return true if allowed and recorded; false if the actor's window quota is exhausted
     */
    public boolean tryConsume(String actorEmail) {
        String key = normalizeActor(actorEmail);
        Deque<Instant> window = actorWindows.computeIfAbsent(key, ignored -> new ArrayDeque<>());
        synchronized (window) {
            Instant now = clock.instant();
            pruneExpired(window, now);
            if (window.size() >= maxInvitations()) {
                return false;
            }
            window.addLast(now);
            return true;
        }
    }

    private void pruneExpired(Deque<Instant> window, Instant now) {
        Instant cutoff = now.minusSeconds(windowSeconds());
        while (!window.isEmpty() && !window.peekFirst().isAfter(cutoff)) {
            window.removeFirst();
        }
    }

    private int maxInvitations() {
        int configured = properties != null ? properties.getRateLimitMaxInvitations() : 50;
        return configured > 0 ? configured : 50;
    }

    private long windowSeconds() {
        long configured = properties != null ? properties.getRateLimitWindowSeconds() : 60L;
        return configured > 0 ? configured : 60L;
    }

    private String normalizeActor(String actorEmail) {
        return actorEmail == null ? "" : actorEmail.trim().toLowerCase(Locale.ROOT);
    }
}
