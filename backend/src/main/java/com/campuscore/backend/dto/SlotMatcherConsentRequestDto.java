package com.campuscore.backend.dto;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.JsonToken;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.JsonDeserializer;
import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import com.fasterxml.jackson.databind.exc.InvalidFormatException;
import jakarta.validation.constraints.NotNull;

import java.io.IOException;

public class SlotMatcherConsentRequestDto {

    @NotNull(message = "Consent value is required")
    @JsonDeserialize(using = StrictBooleanDeserializer.class)
    private Boolean consented;

    public Boolean getConsented() {
        return consented;
    }

    public void setConsented(Boolean consented) {
        this.consented = consented;
    }

    /**
     * Rejects strings ("true", "false", ""), numbers (1, 0), and non-boolean JSON tokens
     * instead of allowing Jackson's default coercion into Boolean.
     */
    public static class StrictBooleanDeserializer extends JsonDeserializer<Boolean> {
        @Override
        public Boolean deserialize(JsonParser p, DeserializationContext ctxt) throws IOException {
            JsonToken token = p.currentToken();
            if (token == JsonToken.VALUE_TRUE) {
                return Boolean.TRUE;
            }
            if (token == JsonToken.VALUE_FALSE) {
                return Boolean.FALSE;
            }
            if (token == JsonToken.VALUE_NULL) {
                return null;
            }
            String valueText = token != null && token.isScalarValue()
                    ? p.getText()
                    : String.valueOf(token);
            throw InvalidFormatException.from(
                    p,
                    "Consent value must be a JSON boolean (true or false).",
                    valueText,
                    Boolean.class
            );
        }
    }
}
