package com.campuscore.backend.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

import java.util.List;

@Component
@ConfigurationProperties(prefix = "application.magic-link")
public class MagicLinkProperties {

    public static final List<String> DEFAULT_ALLOWED_EMAIL_DOMAINS = List.of(
            "uom.lk",
            "mrt.ac.lk",
            "university.edu",
            "campus.edu",
            "university.test"
    );

    private String baseUrl;
    private List<String> allowedEmailDomains = DEFAULT_ALLOWED_EMAIL_DOMAINS;
    private int rateLimitMaxInvitations = 50;
    private long rateLimitWindowSeconds = 60L;
    private int maxBulkBatchSize = 100;

    public String getBaseUrl() { return baseUrl; }

    public void setBaseUrl(String baseUrl) { this.baseUrl = baseUrl; }

    public List<String> getAllowedEmailDomains() { return allowedEmailDomains; }

    public void setAllowedEmailDomains(List<String> allowedEmailDomains) {
        this.allowedEmailDomains = allowedEmailDomains;
    }

    public int getRateLimitMaxInvitations() { return rateLimitMaxInvitations; }

    public void setRateLimitMaxInvitations(int rateLimitMaxInvitations) {
        this.rateLimitMaxInvitations = rateLimitMaxInvitations;
    }

    public long getRateLimitWindowSeconds() { return rateLimitWindowSeconds; }

    public void setRateLimitWindowSeconds(long rateLimitWindowSeconds) {
        this.rateLimitWindowSeconds = rateLimitWindowSeconds;
    }

    public int getMaxBulkBatchSize() { return maxBulkBatchSize; }

    public void setMaxBulkBatchSize(int maxBulkBatchSize) {
        this.maxBulkBatchSize = maxBulkBatchSize;
    }
}
