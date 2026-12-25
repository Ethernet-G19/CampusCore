
CREATE TABLE calendar_events (
    id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    title       VARCHAR(200) NOT NULL,
    description TEXT,
    event_type  VARCHAR(20)  NOT NULL,
    scope       VARCHAR(20)  NOT NULL,
    faculty_id  UUID                  REFERENCES faculties(id) ON DELETE RESTRICT,
    degree_id   UUID                  REFERENCES degrees(id)   ON DELETE RESTRICT,
    batch_id    UUID                  REFERENCES batches(id)   ON DELETE RESTRICT,
    start_time  TIMESTAMPTZ  NOT NULL,
    end_time    TIMESTAMPTZ  NOT NULL,
    timezone    VARCHAR(64)  NOT NULL DEFAULT 'Asia/Colombo',
    created_by  UUID         NOT NULL REFERENCES users(id)     ON DELETE RESTRICT,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),

    CONSTRAINT ck_calendar_event_type CHECK (
        event_type IN ('LECTURE', 'EXAM', 'DEADLINE', 'EVENT')
    ),
    CONSTRAINT ck_calendar_event_scope CHECK (
        scope IN ('GENERAL', 'FACULTY', 'DEGREE', 'BATCH')
    ),
    CONSTRAINT ck_calendar_event_time_order CHECK (
        end_time > start_time
    ),
    CONSTRAINT ck_calendar_event_scope_hierarchy CHECK (
        (scope = 'GENERAL' AND faculty_id IS NULL AND degree_id IS NULL AND batch_id IS NULL) OR
        (scope = 'FACULTY' AND faculty_id IS NOT NULL AND degree_id IS NULL AND batch_id IS NULL) OR
        (scope = 'DEGREE'  AND faculty_id IS NOT NULL AND degree_id IS NOT NULL AND batch_id IS NULL) OR
        (scope = 'BATCH'   AND faculty_id IS NOT NULL AND degree_id IS NOT NULL AND batch_id IS NOT NULL)
    )
);

CREATE INDEX idx_calendar_events_time_range ON calendar_events (start_time, end_time);
CREATE INDEX idx_calendar_events_scope      ON calendar_events (scope);
CREATE INDEX idx_calendar_events_faculty    ON calendar_events (faculty_id);
CREATE INDEX idx_calendar_events_degree     ON calendar_events (degree_id);
CREATE INDEX idx_calendar_events_batch      ON calendar_events (batch_id);
CREATE INDEX idx_calendar_events_created_by ON calendar_events (created_by);

CREATE TABLE user_busy_slots (
    id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day_of_week SMALLINT     NOT NULL,
    start_time  TIME         NOT NULL,
    end_time    TIME         NOT NULL,
    zone_id     VARCHAR(64)  NOT NULL DEFAULT 'Asia/Colombo',
    is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),

    CONSTRAINT ck_user_busy_slots_day_of_week CHECK (
        day_of_week BETWEEN 1 AND 7
    ),
    CONSTRAINT ck_user_busy_slots_time_order CHECK (
        end_time > start_time
    )
);

CREATE INDEX idx_user_busy_slots_user_active ON user_busy_slots (user_id, is_active);
CREATE INDEX idx_user_busy_slots_day         ON user_busy_slots (day_of_week);

CREATE TABLE slot_matcher_consents (
    user_id    UUID        PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    consented  BOOLEAN     NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);