"""Verify fresh and existing V1-V4 schemas in isolated, rolled-back PostgreSQL schemas.

Run: python scripts/verify_iam_migration.py
Uses PGHOST/PGPORT/PGUSER/PGDATABASE/PGPASSWORD (or DB_USERNAME/DB_PASSWORD).
Never applies migrations to the application's schema.
"""
import os
import subprocess
import uuid
from pathlib import Path

migrations = Path(__file__).resolve().parents[1] / "src" / "main" / "resources" / "db" / "migration"
env = os.environ.copy()
env.setdefault("PGPASSWORD", os.environ.get("DB_PASSWORD", "1234"))
env.setdefault("PGCONNECT_TIMEOUT", "5")
command = [
    "psql", "-X", "-w", "-h", os.environ.get("PGHOST", "localhost"),
    "-p", os.environ.get("PGPORT", "5432"),
    "-U", os.environ.get("PGUSER", os.environ.get("DB_USERNAME", "postgres")),
    "-d", os.environ.get("PGDATABASE", "postgres"), "-v", "ON_ERROR_STOP=1", "-q",
]


def migration_sql(name):
    return (migrations / name).read_text(encoding="utf-8") + "\n"


def verify(schema, sql):
    wrapped = f"BEGIN; CREATE SCHEMA {schema}; SET LOCAL search_path TO {schema}, public;\n"
    wrapped += sql
    wrapped += "\nROLLBACK;\n"
    result = subprocess.run(
        command, input=wrapped, text=True, env=env, capture_output=True, timeout=30
    )
    print(result.stdout, end="")
    print(result.stderr, end="")
    if result.returncode:
        raise SystemExit(result.returncode)


common = (
    migration_sql("V1__create_academic_schema.sql")
    + migration_sql("V2__create_iam_tables.sql")
)

fresh_checks = """
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='refresh_tokens' AND column_name='token_hash') THEN RAISE EXCEPTION 'Fresh schema missing refresh token_hash'; END IF;
 IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='magic_link_tokens' AND column_name='token_hash') THEN RAISE EXCEPTION 'Fresh schema missing magic-link token_hash'; END IF;
 IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name IN ('refresh_tokens','magic_link_tokens') AND column_name='token') THEN RAISE EXCEPTION 'Fresh schema retains legacy token column'; END IF;
END $$;
SELECT 'PASS: fresh V1-V4 schema uses token_hash';
"""

existing_data = """
INSERT INTO faculties(id,name) VALUES ('00000000-0000-0000-0000-000000000001','Test Faculty');
INSERT INTO users(id,email,first_name,last_name,role,faculty_id) VALUES ('00000000-0000-0000-0000-000000000002','Student@Campus.edu','Test','User','STUDENT','00000000-0000-0000-0000-000000000001');
INSERT INTO refresh_tokens(token,user_id,expiry_date) VALUES
 ('old-refresh-one','00000000-0000-0000-0000-000000000002',now()+interval '1 day'),
 ('old-refresh-two','00000000-0000-0000-0000-000000000002',now()+interval '2 days');
INSERT INTO magic_link_tokens(token,email,assigned_role,expires_at) VALUES
 ('old-magic','Rep@Campus.edu','MAIN_REP',now()+interval '1 day');
"""

existing_checks = """
DO $$ BEGIN
 IF (SELECT COUNT(*) FROM faculties) <> 1 THEN RAISE EXCEPTION 'Academic data lost'; END IF;
 IF (SELECT email FROM users LIMIT 1) <> 'student@campus.edu' THEN RAISE EXCEPTION 'Email normalization failed'; END IF;
 IF (SELECT COUNT(*) FROM refresh_tokens) <> 2 THEN RAISE EXCEPTION 'Refresh token records lost'; END IF;
 IF NOT EXISTS (SELECT 1 FROM refresh_tokens WHERE token_hash=encode(sha256(convert_to('old-refresh-one','UTF8')),'hex')) THEN RAISE EXCEPTION 'Refresh token conversion failed'; END IF;
 IF NOT EXISTS (SELECT 1 FROM refresh_tokens WHERE token_hash=encode(sha256(convert_to('old-refresh-two','UTF8')),'hex')) THEN RAISE EXCEPTION 'Second refresh token conversion failed'; END IF;
 IF (SELECT COUNT(*) FROM refresh_tokens WHERE revoked=false) <> 1 THEN RAISE EXCEPTION 'Active refresh token cleanup failed'; END IF;
 IF NOT EXISTS (SELECT 1 FROM magic_link_tokens WHERE token_hash=encode(sha256(convert_to('old-magic','UTF8')),'hex')) THEN RAISE EXCEPTION 'Magic-link conversion failed'; END IF;
 IF (SELECT email FROM magic_link_tokens LIMIT 1) <> 'rep@campus.edu' THEN RAISE EXCEPTION 'Magic-link email normalization failed'; END IF;
 IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='refresh_tokens' AND column_name='token_hash') THEN RAISE EXCEPTION 'Refresh token_hash column missing'; END IF;
 IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='magic_link_tokens' AND column_name='token_hash') THEN RAISE EXCEPTION 'Magic-link token_hash column missing'; END IF;
 IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name IN ('refresh_tokens','magic_link_tokens') AND column_name='token') THEN RAISE EXCEPTION 'Legacy token column remains'; END IF;
 BEGIN
  UPDATE users SET role='INVALID'; RAISE EXCEPTION 'Invalid role accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  UPDATE magic_link_tokens SET assigned_role='INVALID'; RAISE EXCEPTION 'Invalid invitation role accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  INSERT INTO users(email,first_name,last_name,role) VALUES ('STUDENT@CAMPUS.EDU','Duplicate','User','STUDENT'); RAISE EXCEPTION 'Duplicate email accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
  DELETE FROM faculties; RAISE EXCEPTION 'Referenced faculty deleted';
 EXCEPTION WHEN restrict_violation OR foreign_key_violation THEN NULL; END;
 BEGIN
  INSERT INTO refresh_tokens(token_hash,user_id,expiry_date) VALUES (repeat('a',64),'00000000-0000-0000-0000-000000000002',now()+interval '1 day'); RAISE EXCEPTION 'Multiple active tokens accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
END $$;
SELECT 'PASS: V1-V4 upgrade preserves records, hashes tokens, and enforces constraints';
"""

verify(
    "iam_fresh_" + uuid.uuid4().hex,
    common
    + migration_sql("V3__harden_iam_security.sql")
    + migration_sql("V4__rename_iam_token_columns.sql")
    + fresh_checks,
)
verify(
    "iam_upgrade_" + uuid.uuid4().hex,
    common
    + existing_data
    + migration_sql("V3__harden_iam_security.sql")
    + migration_sql("V4__rename_iam_token_columns.sql")
    + existing_checks,
)
