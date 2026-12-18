package com.campuscore.backend.service;

import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Notice;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.Role;

import java.util.Objects;

/**
 * Decides whether one user may see one notice. Must agree with the SQL in
 * NoticeRepository.findVisibleToBatchMember. Fails closed: any missing data means "no".
 */
public final class NoticeVisibility {

    private NoticeVisibility() {
    }

    public static boolean isVisibleTo(User actor, Notice notice) {
        if (actor == null || notice == null || notice.getAudience() == null) {
            return false;
        }
        if (actor.getRole() == Role.SYSTEM_ADMIN) {
            return true;
        }
        switch (notice.getAudience()) {
            case GENERAL:
                return true;
            case FACULTY:
                return sameFaculty(actor, notice);
            case BATCH:
    return AccountScope.consistentBatch(actor) != null
            && sameFaculty(actor, notice) && sameBatchNumber(actor, notice);
case DEGREE_BATCH:
    return AccountScope.consistentBatch(actor) != null
            && sameFaculty(actor, notice)
            && (sameBatchRow(actor, notice) || mainRepSeesCohortDegree(actor, notice));
            default:
                return false;
        }
    }

    private static boolean sameFaculty(User actor, Notice notice) {
        return actor.getFaculty() != null
                && notice.getFaculty() != null
                && Objects.equals(actor.getFaculty().getId(), notice.getFaculty().getId());
    }

    private static boolean sameBatchNumber(User actor, Notice notice) {
        Batch batch = actor.getBatch();
        return batch != null
                && batch.getBatchNumber() != null
                && notice.getBatchNumber() != null
                && batch.getBatchNumber().equals(notice.getBatchNumber());
    }

    private static boolean sameBatchRow(User actor, Notice notice) {
        return actor.getBatch() != null
                && notice.getBatch() != null
                && actor.getBatch().getId() != null
                && actor.getBatch().getId().equals(notice.getBatch().getId());
    }

        private static boolean mainRepSeesCohortDegree(User actor, Notice notice) {
        Batch actorBatch = actor.getBatch();
        Batch noticeBatch = notice.getBatch();
        return actor.getRole() == Role.MAIN_REP
                && sameFaculty(actor, notice)
                && actorBatch != null && actorBatch.getBatchNumber() != null
                && noticeBatch != null
                && actorBatch.getBatchNumber().equals(noticeBatch.getBatchNumber());
    }
}