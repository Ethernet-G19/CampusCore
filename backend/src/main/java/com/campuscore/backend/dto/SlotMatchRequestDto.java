package com.campuscore.backend.dto;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.JsonToken;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.JsonDeserializer;
import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import com.fasterxml.jackson.databind.exc.InvalidFormatException;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.io.IOException;
import java.time.Instant;
import java.util.UUID;

/**
 * Request payload for batch slot matching.
 * Supports whole-minute durations between 15 and 1,440 minutes (24-hour cap), defaulting to 30 when omitted.
 */
public class SlotMatchRequestDto {

    private UUID batchId;

    @NotNull(message = "Window start ('from') is required")
    private Instant from;

    @NotNull(message = "Window end ('to') is required")
    private Instant to;

    @Min(value = 15, message = "Minimum meeting duration must be at least 15 minutes")
    @Max(value = 1440, message = "Minimum meeting duration must not exceed 1440 minutes")
    @JsonDeserialize(using = StrictWholeMinutesDeserializer.class)
    private Integer minDurationMinutes = 30;

    @Size(max = 64, message = "Timezone identifier must not exceed 64 characters")
    private String zoneId;

    public UUID getBatchId() {
        return batchId;
    }

    public void setBatchId(UUID batchId) {
        this.batchId = batchId;
    }

    public Instant getFrom() {
        return from;
    }

    public void setFrom(Instant from) {
        this.from = from;
    }

    public Instant getTo() {
        return to;
    }

    public void setTo(Instant to) {
        this.to = to;
    }

    public Integer getMinDurationMinutes() {
        return minDurationMinutes;
    }

    public void setMinDurationMinutes(Integer minDurationMinutes) {
        this.minDurationMinutes = minDurationMinutes;
    }

    public String getZoneId() {
        return zoneId;
    }

    public void setZoneId(String zoneId) {
        this.zoneId = zoneId;
    }

    /**
     * Rejects floats/decimals (e.g. 30.75), blank/nonnumeric strings, and non-integer tokens
     * instead of allowing Jackson's default float-to-int truncation or empty-string-to-null coercion.
     */
    public static class StrictWholeMinutesDeserializer extends JsonDeserializer<Integer> {
        @Override
        public Integer deserialize(JsonParser p, DeserializationContext ctxt) throws IOException {
            JsonToken token = p.currentToken();
            if (token == JsonToken.VALUE_NUMBER_INT) {
                return p.getIntValue();
            }
            if (token == JsonToken.VALUE_NULL) {
                return null;
            }
            String valueText = token != null && token.isScalarValue()
                    ? p.getText()
                    : String.valueOf(token);
            throw InvalidFormatException.from(
                    p,
                    "Minimum meeting duration must be a whole number of minutes between 15 and 1440.",
                    valueText,
                    Integer.class
            );
        }
    }
}
