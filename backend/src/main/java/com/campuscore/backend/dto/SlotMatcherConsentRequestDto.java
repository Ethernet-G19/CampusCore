package com.campuscore.backend.dto;

import jakarta.validation.constraints.NotNull;

public class SlotMatcherConsentRequestDto {

    @NotNull(message = "Consent value is required")
    private Boolean consented;

    public Boolean getConsented() {
        return consented;
    }

    public void setConsented(Boolean consented) {
        this.consented = consented;
    }
}
