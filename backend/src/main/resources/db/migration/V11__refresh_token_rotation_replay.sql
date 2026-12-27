ALTER TABLE refresh_tokens
    ADD COLUMN replaced_by_token_hash VARCHAR(64),
    ADD COLUMN replaced_at TIMESTAMPTZ;

CREATE INDEX idx_refresh_tokens_replaced_at
    ON refresh_tokens (replaced_at)
    WHERE replaced_at IS NOT NULL;
