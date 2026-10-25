-- V2 and V3 were already applied with the legacy "token" column names.
-- Rename in place so the existing token hashes and migration history are preserved.
ALTER TABLE refresh_tokens RENAME COLUMN token TO token_hash;
ALTER TABLE refresh_tokens RENAME CONSTRAINT uq_refresh_token TO uq_refresh_token_hash;

ALTER TABLE magic_link_tokens RENAME COLUMN token TO token_hash;
ALTER TABLE magic_link_tokens RENAME CONSTRAINT uq_magic_link_token TO uq_magic_link_token_hash;
