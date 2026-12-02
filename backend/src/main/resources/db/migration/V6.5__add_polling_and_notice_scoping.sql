-- ============================================================
-- V7: Notice scoping (BATCH, DEGREE_BATCH) and embedded polls
-- Ticket #36
-- ============================================================

-- 1. Notice scoping columns (all nullable: old rows stay valid)
ALTER TABLE notices ADD COLUMN degree_id    UUID REFERENCES degrees(id) ON DELETE RESTRICT;
ALTER TABLE notices ADD COLUMN batch_id     UUID REFERENCES batches(id) ON DELETE RESTRICT;
ALTER TABLE notices ADD COLUMN batch_number VARCHAR(20);

-- 2. Replace the old audience rules
ALTER TABLE notices DROP CONSTRAINT ck_notice_audience;
ALTER TABLE notices DROP CONSTRAINT ck_notice_faculty_audience;

ALTER TABLE notices ADD CONSTRAINT ck_notice_audience
    CHECK (audience IN ('GENERAL', 'FACULTY', 'BATCH', 'DEGREE_BATCH'));

-- Each audience allows exactly one shape
ALTER TABLE notices ADD CONSTRAINT ck_notice_audience_shape CHECK (
    (audience = 'GENERAL'      AND faculty_id IS NULL     AND degree_id IS NULL     AND batch_id IS NULL     AND batch_number IS NULL) OR
    (audience = 'FACULTY'      AND faculty_id IS NOT NULL AND degree_id IS NULL     AND batch_id IS NULL     AND batch_number IS NULL) OR
    (audience = 'BATCH'        AND faculty_id IS NOT NULL AND degree_id IS NULL     AND batch_id IS NULL     AND batch_number IS NOT NULL) OR
    (audience = 'DEGREE_BATCH' AND faculty_id IS NOT NULL AND degree_id IS NOT NULL AND batch_id IS NOT NULL AND batch_number IS NULL)
);

-- Batch audiences live in the Academics tab only (old rows unaffected)
ALTER TABLE notices ADD CONSTRAINT ck_notice_batch_category
    CHECK (audience NOT IN ('BATCH', 'DEGREE_BATCH') OR category = 'ACADEMIC');

ALTER TABLE notices ADD CONSTRAINT ck_notice_batch_number_format
    CHECK (batch_number IS NULL OR batch_number ~ '^B[0-9]{1,6}$');

CREATE INDEX idx_notices_degree       ON notices (degree_id);
CREATE INDEX idx_notices_batch        ON notices (batch_id);
CREATE INDEX idx_notices_batch_number ON notices (batch_number);

-- 3. Polls (one optional poll per notice)
CREATE TABLE polls (
    id         UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    notice_id  UUID         NOT NULL UNIQUE REFERENCES notices(id) ON DELETE RESTRICT,
    question   VARCHAR(500) NOT NULL,
    closes_at  TIMESTAMPTZ  NOT NULL,
    closed_at  TIMESTAMPTZ,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_poll_question_not_blank CHECK (length(trim(question)) > 0)
);

CREATE TABLE poll_options (
    id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    poll_id     UUID         NOT NULL REFERENCES polls(id) ON DELETE RESTRICT,
    option_text VARCHAR(255) NOT NULL,
    position    SMALLINT     NOT NULL,
    CONSTRAINT ck_poll_option_text_not_blank CHECK (length(trim(option_text)) > 0),
    CONSTRAINT ck_poll_option_position CHECK (position >= 0),
    CONSTRAINT uq_poll_option_position UNIQUE (poll_id, position),
    -- needed so a vote can point at (poll_id, option_id) together
    CONSTRAINT uq_poll_option_poll_id_id UNIQUE (poll_id, id)
);

CREATE TABLE poll_votes (
    id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    poll_id    UUID        NOT NULL REFERENCES polls(id) ON DELETE RESTRICT,
    option_id  UUID        NOT NULL,
    user_id    UUID        NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- one vote per user per poll
    CONSTRAINT uq_poll_vote_user UNIQUE (poll_id, user_id),
    -- the option must belong to the SAME poll
    CONSTRAINT fk_poll_vote_option FOREIGN KEY (poll_id, option_id)
        REFERENCES poll_options (poll_id, id) ON DELETE RESTRICT
);

CREATE INDEX idx_poll_votes_option ON poll_votes (option_id);