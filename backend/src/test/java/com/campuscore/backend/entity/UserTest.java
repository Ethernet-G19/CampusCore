package com.campuscore.backend.entity;

import com.campuscore.backend.enums.Role;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import jakarta.validation.ValidatorFactory;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.GrantedAuthority;

import java.util.Collection;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class UserTest {

    private static Validator validator;

    @BeforeAll
    static void setUpValidator() {
        ValidatorFactory factory = Validation.buildDefaultValidatorFactory();
        validator = factory.getValidator();
    }

    @Test
    @DisplayName("Should create User with valid properties and validate UserDetails methods")
    void shouldCreateUserWithValidProperties() {
        UUID id = UUID.randomUUID();
        User user = new User();
        user.setId(id);
        user.setEmail("jane.doe@university.edu");
        user.setPassword("encodedPassword123");
        user.setFirstName("Jane");
        user.setLastName("Doe");
        user.setRole(Role.FACULTY_ADMIN);
        user.setActivated(true);

        Set<ConstraintViolation<User>> violations = validator.validate(user);
        assertTrue(violations.isEmpty(), "Valid user should not produce violations");

        // UserDetails contracts
        assertEquals("jane.doe@university.edu", user.getUsername());
        assertEquals("encodedPassword123", user.getPassword());
        assertTrue(user.isEnabled());
        assertTrue(user.isAccountNonExpired());
        assertTrue(user.isAccountNonLocked());
        assertTrue(user.isCredentialsNonExpired());

        Collection<? extends GrantedAuthority> authorities = user.getAuthorities();
        assertEquals(1, authorities.size());
        assertEquals("ROLE_FACULTY_ADMIN", authorities.iterator().next().getAuthority());
    }

    @Test
    @DisplayName("User should normalize email to trimmed lowercase")
    void shouldNormalizeEmailToLowercase() {
        User user = new User();
        user.setEmail("  Jane.Doe@CampusCore.EDU  ");
        assertEquals("jane.doe@campuscore.edu", user.getEmail());

        user.onCreate();
        assertEquals("jane.doe@campuscore.edu", user.getEmail());
    }

    @Test
    @DisplayName("User should be disabled when isActivated is false")
    void userShouldBeDisabledWhenNotActivated() {
        User user = new User();
        user.setEmail("inactive@university.edu");
        user.setActivated(false);

        assertFalse(user.isEnabled());
    }

    @Test
    @DisplayName("Should fail validation on invalid email")
    void shouldFailValidationOnInvalidEmail() {
        User user = new User();
        user.setEmail("not-valid-email");
        user.setFirstName("John");
        user.setLastName("Doe");
        user.setRole(Role.STUDENT);

        Set<ConstraintViolation<User>> violations = validator.validate(user);
        assertFalse(violations.isEmpty());
        assertTrue(violations.stream().anyMatch(v -> v.getPropertyPath().toString().equals("email")));
    }

    @Test
    @DisplayName("Should fail validation on blank first and last name")
    void shouldFailValidationOnBlankNames() {
        User user = new User();
        user.setEmail("john@university.edu");
        user.setFirstName("");
        user.setLastName("  ");
        user.setRole(Role.STUDENT);

        Set<ConstraintViolation<User>> violations = validator.validate(user);
        assertEquals(2, violations.size());
    }

    @Test
    @DisplayName("Should verify equals and hashCode by id")
    void shouldVerifyEqualsAndHashCode() {
        UUID id1 = UUID.randomUUID();
        UUID id2 = UUID.randomUUID();

        User user1 = new User();
        user1.setId(id1);
        user1.setEmail("u1@campus.edu");

        User user2 = new User();
        user2.setId(id1);
        user2.setEmail("u2@campus.edu");

        User user3 = new User();
        user3.setId(id2);

        assertEquals(user1, user2);
        assertEquals(user1.hashCode(), user2.hashCode());
        assertNotEquals(user1, user3);
    }
}
