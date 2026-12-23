package com.campuscore.backend.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

/** Faculty ownership is immutable. An empty description clears its text. Null means unchanged. */
public record FacilityUpdateDto(
        @Size(max = 150) @Pattern(regexp = "(?s).*\\S.*", message = "Name must not be blank") String name,
        @Size(max = 255) @Pattern(regexp = "(?s).*\\S.*", message = "Location must not be blank") String location,
        @Size(max = 2000) String description,
        @Positive Integer capacity, Boolean active) {

    @JsonIgnore
    @AssertTrue(message = "At least one facility field is required")
    public boolean isAnyFieldPresent() {
        return name != null || location != null || description != null || capacity != null || active != null;
    }
}
