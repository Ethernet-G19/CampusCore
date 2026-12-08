package com.campuscore.backend.service;

import com.campuscore.backend.config.MagicLinkProperties;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;

class InvitationRateLimiterTest {

    @Test
    void enforcesQuotaPerActorAndRefillsAfterWindowExpires() {
        MagicLinkProperties properties = new MagicLinkProperties();
        properties.setRateLimitMaxInvitations(2);
        properties.setRateLimitWindowSeconds(60);

        AtomicReference<Instant> now = new AtomicReference<>(Instant.parse("2026-11-28T10:00:00Z"));
        Clock clock = new Clock() {
            @Override public ZoneId getZone() { return ZoneId.of("UTC"); }
            @Override public Clock withZone(ZoneId zone) { return this; }
            @Override public Instant instant() { return now.get(); }
        };

        InvitationRateLimiter limiter = new InvitationRateLimiter(properties, clock);

        assertEquals(2, limiter.remainingQuota("rep@uom.lk"));
        assertTrue(limiter.tryConsume("rep@uom.lk"));
        assertTrue(limiter.tryConsume("REP@UOM.LK"));
        assertFalse(limiter.tryConsume("rep@uom.lk"));
        assertEquals(0, limiter.remainingQuota("rep@uom.lk"));

        // Separate actor has an independent quota
        assertEquals(2, limiter.remainingQuota("other@uom.lk"));
        assertTrue(limiter.tryConsume("other@uom.lk"));

        // Advancing past window refills quota
        now.set(now.get().plusSeconds(61));
        assertEquals(2, limiter.remainingQuota("rep@uom.lk"));
        assertTrue(limiter.tryConsume("rep@uom.lk"));
    }
}
