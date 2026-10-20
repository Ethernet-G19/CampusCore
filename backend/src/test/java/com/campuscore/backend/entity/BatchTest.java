package com.campuscore.backend.entity;

import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import jakarta.validation.ValidatorFactory;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class BatchTest {

    private static Validator validator;

    @BeforeAll
    static void setUpValidator() {
        ValidatorFactory factory = Validation.buildDefaultValidatorFactory();
        validator = factory.getValidator();
    }

    @Test
    @DisplayName("Should create Batch with valid properties")
    void shouldCreateBatchWithValidProperties() {
        UUID id = UUID.randomUUID();
        Faculty faculty = new Faculty("Faculty of Computing");
        Degree degree = new Degree("Software Engineering", faculty);
        Batch batch = new Batch(id, "Y1S1 2024 Regular", "2024", degree);

        assertEquals(id, batch.getId());
        assertEquals("Y1S1 2024 Regular", batch.getName());
        assertEquals("2024", batch.getYear());
        assertEquals(degree, batch.getDegree());

        Set<ConstraintViolation<Batch>> violations = validator.validate(batch);
        assertTrue(violations.isEmpty(), "Valid batch should not have violations");
    }

    @Test
    @DisplayName("Should fail validation when batch name is blank")
    void shouldFailValidationWhenNameIsBlank() {
        Faculty faculty = new Faculty("Faculty of Computing");
        Degree degree = new Degree("Software Engineering", faculty);
        Batch batch = new Batch("  ", "2024", degree);

        Set<ConstraintViolation<Batch>> violations = validator.validate(batch);
        assertFalse(violations.isEmpty(), "Blank name should produce violation");
        assertTrue(violations.stream().anyMatch(v -> v.getPropertyPath().toString().equals("name")));
    }

    @Test
    @DisplayName("Should fail validation when year is not 4 digits")
    void shouldFailValidationWhenYearIsNotFourDigits() {
        Faculty faculty = new Faculty("Faculty of Computing");
        Degree degree = new Degree("Software Engineering", faculty);

        Batch batchShortYear = new Batch("Batch 24", "24", degree);
        Set<ConstraintViolation<Batch>> violationsShort = validator.validate(batchShortYear);
        assertFalse(violationsShort.isEmpty(), "Short year should produce violation");

        Batch batchAlphaYear = new Batch("Batch 2024", "202a", degree);
        Set<ConstraintViolation<Batch>> violationsAlpha = validator.validate(batchAlphaYear);
        assertFalse(violationsAlpha.isEmpty(), "Alphanumeric year should produce violation");
    }

    @Test
    @DisplayName("Should fail validation when degree is null")
    void shouldFailValidationWhenDegreeIsNull() {
        Batch batch = new Batch("Batch 2024", "2024", null);

        Set<ConstraintViolation<Batch>> violations = validator.validate(batch);
        assertFalse(violations.isEmpty(), "Null degree should produce violation");
        assertTrue(violations.stream().anyMatch(v -> v.getPropertyPath().toString().equals("degree")));
    }

    @Test
    @DisplayName("Should fail validation when name exceeds 100 characters")
    void shouldFailValidationWhenNameExceedsLimit() {
        Faculty faculty = new Faculty("Faculty of Computing");
        Degree degree = new Degree("Software Engineering", faculty);
        String longName = "B".repeat(101);
        Batch batch = new Batch(longName, "2024", degree);

        Set<ConstraintViolation<Batch>> violations = validator.validate(batch);
        assertFalse(violations.isEmpty(), "Name exceeding 100 chars should produce violation");
    }

    @Test
    @DisplayName("Should verify equals and hashCode by id")
    void shouldVerifyEqualsAndHashCode() {
        UUID id1 = UUID.randomUUID();
        UUID id2 = UUID.randomUUID();
        Faculty faculty = new Faculty("Faculty of Computing");
        Degree degree = new Degree("SE", faculty);

        Batch batch1 = new Batch(id1, "Batch 1", "2024", degree);
        Batch batch2 = new Batch(id1, "Batch 1 Updated", "2024", degree);
        Batch batch3 = new Batch(id2, "Batch 2", "2024", degree);

        assertEquals(batch1, batch2);
        assertEquals(batch1.hashCode(), batch2.hashCode());
        assertNotEquals(batch1, batch3);
    }
}
