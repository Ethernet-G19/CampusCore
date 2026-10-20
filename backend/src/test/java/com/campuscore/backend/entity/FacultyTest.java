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

class FacultyTest {

    private static Validator validator;

    @BeforeAll
    static void setUpValidator() {
        ValidatorFactory factory = Validation.buildDefaultValidatorFactory();
        validator = factory.getValidator();
    }

    @Test
    @DisplayName("Should create Faculty with valid properties")
    void shouldCreateFacultyWithValidProperties() {
        UUID id = UUID.randomUUID();
        Faculty faculty = new Faculty(id, "Faculty of Computing");

        assertEquals(id, faculty.getId());
        assertEquals("Faculty of Computing", faculty.getName());
        assertNotNull(faculty.getDegrees());
        assertTrue(faculty.getDegrees().isEmpty());

        Set<ConstraintViolation<Faculty>> violations = validator.validate(faculty);
        assertTrue(violations.isEmpty(), "Valid faculty should not have violations");
    }

    @Test
    @DisplayName("Should fail validation when faculty name is blank")
    void shouldFailValidationWhenNameIsBlank() {
        Faculty faculty = new Faculty("   ");
        Set<ConstraintViolation<Faculty>> violations = validator.validate(faculty);
        assertFalse(violations.isEmpty(), "Blank name should produce violation");
        assertTrue(violations.stream().anyMatch(v -> v.getPropertyPath().toString().equals("name")));
    }

    @Test
    @DisplayName("Should fail validation when faculty name exceeds 150 characters")
    void shouldFailValidationWhenNameExceedsLimit() {
        String longName = "A".repeat(151);
        Faculty faculty = new Faculty(longName);
        Set<ConstraintViolation<Faculty>> violations = validator.validate(faculty);
        assertFalse(violations.isEmpty(), "Name exceeding 150 chars should produce violation");
    }

    @Test
    @DisplayName("Should maintain bidirectional relationship with Degree")
    void shouldMaintainBidirectionalRelationshipWithDegree() {
        Faculty faculty = new Faculty("Faculty of Engineering");
        Degree degree = new Degree("Software Engineering", faculty);

        faculty.addDegree(degree);
        assertEquals(1, faculty.getDegrees().size());
        assertEquals(faculty, degree.getFaculty());

        faculty.removeDegree(degree);
        assertEquals(0, faculty.getDegrees().size());
        assertNull(degree.getFaculty());
    }

    @Test
    @DisplayName("Should verify equals and hashCode by id")
    void shouldVerifyEqualsAndHashCode() {
        UUID id1 = UUID.randomUUID();
        UUID id2 = UUID.randomUUID();

        Faculty faculty1 = new Faculty(id1, "Faculty of Science");
        Faculty faculty2 = new Faculty(id1, "Faculty of Science (Updated)");
        Faculty faculty3 = new Faculty(id2, "Faculty of Business");

        assertEquals(faculty1, faculty2);
        assertEquals(faculty1.hashCode(), faculty2.hashCode());
        assertNotEquals(faculty1, faculty3);
    }
}
