package com.campuscore.backend.service;

import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.User;

import java.util.Objects;

/** The one definition of a usable batch assignment, for publishing and reading. */
final class AccountScope {

    private AccountScope() {
    }

    /** The user's batch, or null if the faculty and batch assignment is missing or conflicting. */
    static Batch consistentBatch(User user) {
        Batch batch = user.getBatch();
        if (user.getFaculty() == null || user.getFaculty().getId() == null
                || batch == null || batch.getDegree() == null || batch.getDegree().getFaculty() == null
                || !Objects.equals(user.getFaculty().getId(), batch.getDegree().getFaculty().getId())) {
            return null;
        }
        return batch;
    }
}