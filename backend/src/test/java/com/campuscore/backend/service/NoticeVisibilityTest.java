package com.campuscore.backend.service;

import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.Notice;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.NoticeAudience;
import com.campuscore.backend.enums.Role;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static com.campuscore.backend.service.NoticeVisibility.isVisibleTo;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class NoticeVisibilityTest {

    private Faculty computing;
    private Faculty science;
    private Batch aiB24;
    private Batch itB24;
    private Batch aiB25;
    private Batch scienceB24;
    private Batch legacy;

    @BeforeEach
    void setUp() {
        computing = new Faculty(UUID.randomUUID(), "Computing");
        science = new Faculty(UUID.randomUUID(), "Science");
        aiB24 = batch(computing, "AI", "B24");
        itB24 = batch(computing, "IT", "B24");
        aiB25 = batch(computing, "AI", "B25");
        scienceB24 = batch(science, "Physics", "B24");
        legacy = batch(computing, "AI", null);
    }

    @Test
    void generalNoticeIsVisibleToEveryone() {
        Notice general = notice(NoticeAudience.GENERAL, null, null, null);

        assertTrue(isVisibleTo(user(Role.STUDENT, null, null), general));
        assertTrue(isVisibleTo(user(Role.STUDENT, computing, aiB24), general));
        assertTrue(isVisibleTo(user(Role.FACULTY_ADMIN, science, null), general));
    }

    @Test
    void facultyNoticeIsVisibleOnlyToThatFaculty() {
        Notice faculty = notice(NoticeAudience.FACULTY, computing, null, null);

        assertTrue(isVisibleTo(user(Role.STUDENT, computing, aiB24), faculty));
        assertTrue(isVisibleTo(user(Role.FACULTY_ADMIN, computing, null), faculty));
        assertFalse(isVisibleTo(user(Role.STUDENT, science, scienceB24), faculty));
        assertFalse(isVisibleTo(user(Role.STUDENT, null, null), faculty));
    }

    @Test
    void cohortNoticeIsVisibleToTheWholeCohortOfThatFacultyOnly() {
        Notice cohort = notice(NoticeAudience.BATCH, computing, "B24", null);

        assertTrue(isVisibleTo(user(Role.STUDENT, computing, aiB24), cohort));
        assertTrue(isVisibleTo(user(Role.STUDENT, computing, itB24), cohort));
        assertFalse(isVisibleTo(user(Role.STUDENT, computing, aiB25), cohort), "B25 must not see B24");
        assertFalse(isVisibleTo(user(Role.STUDENT, science, scienceB24), cohort), "other faculty must not see it");
        assertFalse(isVisibleTo(user(Role.STUDENT, computing, legacy), cohort), "no batch number means no cohort notices");
        assertFalse(isVisibleTo(user(Role.STUDENT, computing, null), cohort), "no batch means no cohort notices");
    }

    @Test
    void degreeBatchNoticeIsVisibleOnlyToThatExactBatch() {
        Notice aiOnly = notice(NoticeAudience.DEGREE_BATCH, computing, null, aiB24);

        assertTrue(isVisibleTo(user(Role.STUDENT, computing, aiB24), aiOnly));
        assertFalse(isVisibleTo(user(Role.STUDENT, computing, itB24), aiOnly), "sibling degree must not see it");
        assertFalse(isVisibleTo(user(Role.STUDENT, computing, aiB25), aiOnly));
        assertFalse(isVisibleTo(user(Role.STUDENT, computing, null), aiOnly));
    }

    @Test
    void systemAdminSeesEverything() {
        User admin = user(Role.SYSTEM_ADMIN, null, null);

        assertTrue(isVisibleTo(admin, notice(NoticeAudience.GENERAL, null, null, null)));
        assertTrue(isVisibleTo(admin, notice(NoticeAudience.FACULTY, science, null, null)));
        assertTrue(isVisibleTo(admin, notice(NoticeAudience.BATCH, computing, "B24", null)));
        assertTrue(isVisibleTo(admin, notice(NoticeAudience.DEGREE_BATCH, computing, null, aiB24)));
    }


    @Test
    void brokenAssignmentSeesNoBatchNotices() {
        Notice cohort = notice(NoticeAudience.BATCH, computing, "B24", null);
        Notice degreeOnly = notice(NoticeAudience.DEGREE_BATCH, computing, null, aiB24);
        Notice otherCohort = notice(NoticeAudience.BATCH, science, "B24", null);

        for (Role role : new Role[] {Role.MAIN_REP, Role.SUB_REP, Role.STUDENT}) {
            assertFalse(isVisibleTo(user(role, null, aiB24), cohort));
            assertFalse(isVisibleTo(user(role, null, aiB24), degreeOnly));
            assertFalse(isVisibleTo(user(role, science, aiB24), degreeOnly));
            assertFalse(isVisibleTo(user(role, science, aiB24), otherCohort));
        }
    }


    @Test
    void degreeNoticeStaysInItsStoredFacultyAfterTheHierarchyChanges() {
        Faculty storedFaculty = new Faculty(UUID.randomUUID(), "Stored faculty");
        Faculty newFaculty = new Faculty(UUID.randomUUID(), "New faculty");
        // The degree was moved to newFaculty after the notice was published for storedFaculty.
        Batch movedBatch = batch(newFaculty, "AI", "B24");
        Notice degreeNotice = notice(NoticeAudience.DEGREE_BATCH, storedFaculty, null, movedBatch);
        for (Role role : java.util.List.of(Role.STUDENT, Role.SUB_REP, Role.MAIN_REP)) {
            assertFalse(isVisibleTo(user(role, newFaculty, movedBatch), degreeNotice), role.name());
        }
        assertTrue(isVisibleTo(user(Role.SYSTEM_ADMIN, null, null), degreeNotice));
    }

    @Test
    void degreeNoticeRemainsVisibleToItsOwnBatchInItsStoredFaculty() {
        Faculty faculty = new Faculty(UUID.randomUUID(), "Faculty");
        Batch batch = batch(faculty, "AI", "B24");
        Notice degreeNotice = notice(NoticeAudience.DEGREE_BATCH, faculty, null, batch);
        for (Role role : java.util.List.of(Role.STUDENT, Role.SUB_REP, Role.MAIN_REP)) {
            assertTrue(isVisibleTo(user(role, faculty, batch), degreeNotice), role.name());
        }
    }
    private Notice notice(NoticeAudience audience, Faculty faculty, String batchNumber, Batch batch) {
        Notice notice = new Notice();
        notice.setId(UUID.randomUUID());
        notice.setAudience(audience);
        notice.setFaculty(faculty);
        notice.setBatchNumber(batchNumber);
        notice.setBatch(batch);
        return notice;
    }

    private User user(Role role, Faculty faculty, Batch batch) {
        User user = new User();
        user.setId(UUID.randomUUID());
        user.setEmail(UUID.randomUUID() + "@campus.edu");
        user.setFirstName("Test");
        user.setLastName(role.name());
        user.setRole(role);
        user.setFaculty(faculty);
        user.setBatch(batch);
        return user;
    }

    private Batch batch(Faculty faculty, String degreeName, String batchNumber) {
        Degree degree = new Degree(UUID.randomUUID(), degreeName, faculty);
        return new Batch(UUID.randomUUID(), degreeName + "-" + batchNumber, "2024", batchNumber, degree);
    }
}