-- ============================================================
-- V5: Noticeboard — notices table
-- Ticket #5 (General Noticeboard MVP)
-- ============================================================

CREATE TABLE notices (
    id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    title       VARCHAR(255) NOT NULL,
    content     TEXT         NOT NULL,
    category    VARCHAR(30)  NOT NULL,
    audience    VARCHAR(30)  NOT NULL,
    author_id   UUID         NOT NULL REFERENCES users(id)     ON DELETE RESTRICT,
    faculty_id  UUID                  REFERENCES faculties(id) ON DELETE RESTRICT,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),

    CONSTRAINT ck_notice_category CHECK (category IN ('ACADEMIC', 'CAMPUS_LIFE')),
    CONSTRAINT ck_notice_audience CHECK (audience IN ('GENERAL', 'FACULTY')),
    CONSTRAINT ck_notice_faculty_audience CHECK (
        (audience = 'FACULTY' AND faculty_id IS NOT NULL) OR
        (audience = 'GENERAL' AND faculty_id IS NULL)
    )
);

-- Fast lookup by audience and category (primary filter on the list view)
CREATE INDEX idx_notices_audience  ON notices (audience);
CREATE INDEX idx_notices_category  ON notices (category);

-- Fast lookup of notices belonging to a specific faculty
CREATE INDEX idx_notices_faculty   ON notices (faculty_id);

-- Fast lookup of notices posted by a specific user
CREATE INDEX idx_notices_author    ON notices (author_id);

-- Default sort order is newest-first
CREATE INDEX idx_notices_created   ON notices (created_at DESC);
