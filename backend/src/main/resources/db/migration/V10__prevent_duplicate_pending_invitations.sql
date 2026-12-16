-- Keep one redeemable invitation per normalized email. Preserve the newest
-- outstanding link if historical data already contains duplicate invitations.
WITH ranked_pending_invitations AS (
    SELECT id,
           ROW_NUMBER() OVER (
               PARTITION BY LOWER(BTRIM(email))
               ORDER BY created_at DESC, id DESC
           ) AS position
    FROM magic_link_tokens
    WHERE is_used = false AND expires_at > CURRENT_TIMESTAMP
)
UPDATE magic_link_tokens
SET is_used = true
WHERE id IN (SELECT id FROM ranked_pending_invitations WHERE position > 1);

UPDATE magic_link_tokens
SET is_used = true
WHERE is_used = false AND expires_at <= CURRENT_TIMESTAMP;

CREATE UNIQUE INDEX uq_magic_link_pending_email
    ON magic_link_tokens (LOWER(BTRIM(email)))
    WHERE is_used = false;
