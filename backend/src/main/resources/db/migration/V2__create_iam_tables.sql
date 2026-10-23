-- ============================================================
-- V2: IAM Tables — users, refresh_tokens, magic_link_tokens
-- ============================================================

CREATE TYPE user_role AS ENUM (
    'SYSTEM_ADMIN',
    'FACULTY_ADMIN',
    'MAIN_REP',
    'SUB_REP',
    'STUDENT'
);

CREATE TABLE users (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    email       VARCHAR(255) NOT NULL,
    password    VARCHAR(255),
    first_name  VARCHAR(100) NOT NULL,
    last_name   VARCHAR(100) NOT NULL,
    role        VARCHAR(30)  NOT NULL,
    is_activated BOOLEAN     NOT NULL DEFAULT FALSE,
    faculty_id  UUID         REFERENCES faculties(id) ON DELETE SET NULL,
    degree_id   UUID         REFERENCES degrees(id)   ON DELETE SET NULL,
    batch_id    UUID         REFERENCES batches(id)   ON DELETE SET NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT uq_user_email UNIQUE (email)
);

CREATE TABLE refresh_tokens (
    id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    token       VARCHAR(512) NOT NULL,
    user_id     UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expiry_date TIMESTAMPTZ  NOT NULL,
    revoked     BOOLEAN      NOT NULL DEFAULT FALSE,
    CONSTRAINT uq_refresh_token UNIQUE (token)
);

CREATE TABLE magic_link_tokens (
    id            UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    token         VARCHAR(512) NOT NULL,
    email         VARCHAR(255) NOT NULL,
    assigned_role VARCHAR(30)  NOT NULL,
    faculty_id    UUID         REFERENCES faculties(id) ON DELETE SET NULL,
    batch_id      UUID         REFERENCES batches(id)   ON DELETE SET NULL,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    expires_at    TIMESTAMPTZ  NOT NULL,
    is_used       BOOLEAN      NOT NULL DEFAULT FALSE,
    CONSTRAINT uq_magic_link_token UNIQUE (token)
);

-- Indexes for fast lookups
CREATE INDEX idx_users_email           ON users (email);
CREATE INDEX idx_refresh_tokens_user   ON refresh_tokens (user_id);
CREATE INDEX idx_magic_link_email      ON magic_link_tokens (email);
