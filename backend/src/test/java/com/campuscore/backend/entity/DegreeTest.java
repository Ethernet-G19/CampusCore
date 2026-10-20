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

class DegreeTest {

    private static Validator validator;

    @BeforeAll
    static void setUpValidator() {
        ValidatorFactory factory = Validation.buildDefaultValidatorFactory();
        validator = factory.getValidator();
    }

    @Test
    @DisplayName("Should create Degree with valid properties")
    void shouldCreateDegreeWithValidProperties() {
        UUID id = UUID.randomUUID();
        Faculty faculty = new Faculty("Faculty of Computing");
        Degree degree = new Degree(id, "BSc (Hons) in Software Engineering", faculty);

        assertEquals(id, degree.getId());
        assertEquals("BSc (Hons) in Software Engineering", degree.getName());
        assertEquals(faculty, degree.getFaculty());
        assertNotNull(degree.getBatches());
        assertTrue(degree.getBatches().isEmpty());

        Set<ConstraintViolation<Degree>> violations = validator.validate(degree);
        assertTrue(violations.isEmpty(), "Valid degree should not have violations");
    }

    @Test
    @DisplayName("Should fail validation when degree name is blank")
    void shouldFailValidationWhenNameIsBlank() {
        Faculty faculty = new Faculty("Faculty of Computing");
        Degree degree = new Degree("  ", faculty);

        Set<ConstraintViolation<Degree>> violations = validator.validate(degree);
        assertFalse(violations.isEmpty(), "Blank name should produce violation");
        assertTrue(violations.stream().anyMatch(v -> v.getPropertyPath().toString().equals("name")));
    }

    @Test
    @DisplayName("Should fail validation when faculty is null")
    void shouldFailValidationWhenFacultyIsNull() {
        Degree degree = new Degree("Information Technology", null);

        Set<ConstraintViolation<Degree>> violations = validator.validate(degree);
        assertFalse(violations.isEmpty(), "Null faculty should produce violation");
        assertTrue(violations.stream().anyMatch(v -> v.getPropertyPath().toString().equals("faculty")));
    }

    @Test
    @DisplayName("Should fail validation when degree name exceeds 150 characters")
    void shouldFailValidationWhenNameExceedsLimit() {
        Faculty faculty = new Faculty("Faculty of Computing");
        String longName = "D".repeat(151);
        Degree degree = new Degree(longName, faculty);

        Set<ConstraintViolation<Degree>> violations = validator.validate(degree);
        assertFalse(violations.isEmpty(), "Name exceeding 150 chars should produce violation");
    }

    @Test
    @DisplayName("Should maintain bidirectional relationship with Batch")
    void shouldMaintainBidirectionalRelationshipWithBatch() {
        Faculty faculty = new Faculty("Faculty of Computing");
        Degree degree = new Degree("Software Engineering", faculty);
        Batch batch = new Batch("Batch 2024", "2024", degree);

        degree.addBatch(batch);
        assertEquals(1, degree.getBatches().size());
        assertEquals(degree, batch.getDegree());

        degree.removeBatch(batch);
        assertEquals(0, degree.getBatches().size());
        assertNull(batch.getDegree());
    }

    @Test
    @DisplayName("Should verify equals and hashCode by id")
    void shouldVerifyEqualsAndHashCode() {
        UUID id1 = UUID.randomUUID();
        UUID id2 = UUID.randomUUID();
        Faculty faculty = new Faculty("Faculty of Computing");

        Degree degree1 = new Degree(id1, "SE", faculty);
        Degree degree2 = new Degree(id1, "SE Updated", faculty);
        Degree degree3 = new Degree(id2, "CS", faculty);

        assertEquals(degree1, degree2);
        assertEquals(degree1.hashCode(), degree2.hashCode());
        assertNotEquals(degree1, degree3);
    }
}
