package com.campuscore.backend.config;

import com.campuscore.backend.service.ApprovedBookingOverlapLookup;
import com.campuscore.backend.service.BookingConflictChecker;
import com.campuscore.backend.service.BookingRules;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import java.time.Clock;

@Configuration
public class BookingConfig {
    @Bean public Clock bookingClock() { return Clock.systemUTC(); }
    @Bean public BookingRules bookingRules(@Qualifier("bookingClock") Clock clock) { return new BookingRules(clock); }
    @Bean public BookingConflictChecker bookingConflictChecker(ApprovedBookingOverlapLookup lookup) {
        return new BookingConflictChecker(lookup);
    }
}
