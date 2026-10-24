-- Fail transactionally on ambiguous existing emails; do not merge accounts silently.
CREATE UNIQUE INDEX uq_users_email_normalized ON users (LOWER(BTRIM(email)));
UPDATE users SET email = LOWER(BTRIM(email));
UPDATE magic_link_tokens SET email = LOWER(BTRIM(email));
ALTER TABLE users ADD CONSTRAINT ck_users_role CHECK (role IN ('SYSTEM_ADMIN','FACULTY_ADMIN','MAIN_REP','SUB_REP','STUDENT'));
ALTER TABLE magic_link_tokens ADD CONSTRAINT ck_magic_role CHECK (assigned_role IN ('SYSTEM_ADMIN','FACULTY_ADMIN','MAIN_REP','SUB_REP','STUDENT'));
DROP TYPE IF EXISTS user_role;

-- Hash any legacy raw credentials, but retain already-hashed values.
UPDATE refresh_tokens
SET token_hash = encode(sha256(convert_to(token_hash, 'UTF8')), 'hex')
WHERE token_hash !~ '^[0-9a-f]{64}$';
UPDATE magic_link_tokens
SET token_hash = encode(sha256(convert_to(token_hash, 'UTF8')), 'hex')
WHERE token_hash !~ '^[0-9a-f]{64}$';
ALTER TABLE refresh_tokens ALTER COLUMN token_hash TYPE VARCHAR(64);
ALTER TABLE magic_link_tokens ALTER COLUMN token_hash TYPE VARCHAR(64);

-- Retain token history, allowing only one active refresh token per user.
WITH ranked AS (
    SELECT id, ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY expiry_date DESC, id) AS position
    FROM refresh_tokens WHERE revoked = false
)
UPDATE refresh_tokens SET revoked = true WHERE id IN (SELECT id FROM ranked WHERE position > 1);
CREATE UNIQUE INDEX uq_refresh_active_user ON refresh_tokens (user_id) WHERE revoked = false;

ALTER TABLE users DROP CONSTRAINT users_faculty_id_fkey;
ALTER TABLE users DROP CONSTRAINT users_degree_id_fkey;
ALTER TABLE users DROP CONSTRAINT users_batch_id_fkey;
ALTER TABLE users ADD FOREIGN KEY (faculty_id) REFERENCES faculties(id) ON DELETE RESTRICT;
ALTER TABLE users ADD FOREIGN KEY (degree_id) REFERENCES degrees(id) ON DELETE RESTRICT;
ALTER TABLE users ADD FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE RESTRICT;
ALTER TABLE magic_link_tokens DROP CONSTRAINT magic_link_tokens_faculty_id_fkey;
ALTER TABLE magic_link_tokens DROP CONSTRAINT magic_link_tokens_batch_id_fkey;
ALTER TABLE magic_link_tokens ADD FOREIGN KEY (faculty_id) REFERENCES faculties(id) ON DELETE RESTRICT;
ALTER TABLE magic_link_tokens ADD FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE RESTRICT;
