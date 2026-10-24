"""Verify V1-V3 against local PostgreSQL in a rolled-back, isolated schema.
Run: python scripts/verify_iam_migration.py
Uses PGHOST/PGPORT/PGUSER/PGDATABASE/PGPASSWORD (or DB_USERNAME/DB_PASSWORD).
Never applies migrations to the application's schema.
"""
import os
import subprocess
import uuid
from pathlib import Path

migrations = Path(__file__).resolve().parents[1] / "src/main/resources/db/migration"
env = os.environ.copy()
env.setdefault("PGPASSWORD", os.environ.get("DB_PASSWORD", "1234"))
env.setdefault("PGCONNECT_TIMEOUT", "5")
schema = "iam_review_" + uuid.uuid4().hex
seed = """
INSERT INTO faculties(id,name) VALUES ('00000000-0000-0000-0000-000000000001','Test Faculty');
INSERT INTO users(id,email,first_name,last_name,role,faculty_id) VALUES ('00000000-0000-0000-0000-000000000002','Student@Campus.edu','Test','User','STUDENT','00000000-0000-0000-0000-000000000001');
INSERT INTO refresh_tokens(token_hash,user_id,expiry_date) VALUES ('old-refresh-one','00000000-0000-0000-0000-000000000002',now()+interval '1 day'),('old-refresh-two','00000000-0000-0000-0000-000000000002',now()+interval '2 days');
INSERT INTO magic_link_tokens(token_hash,email,assigned_role,expires_at) VALUES ('old-magic','Rep@Campus.edu','MAIN_REP',now()+interval '1 day');
"""
checks = """
DO $$ BEGIN
 IF (SELECT COUNT(*) FROM faculties) <> 1 THEN RAISE EXCEPTION 'Academic data lost'; END IF;
 IF (SELECT email FROM users LIMIT 1) <> 'student@campus.edu' THEN RAISE EXCEPTION 'Email normalization failed'; END IF;
 IF NOT EXISTS (SELECT 1 FROM refresh_tokens WHERE token_hash=encode(sha256(convert_to('old-refresh-one','UTF8')),'hex')) THEN RAISE EXCEPTION 'Refresh conversion failed'; END IF;
 IF NOT EXISTS (SELECT 1 FROM magic_link_tokens WHERE token_hash=encode(sha256(convert_to('old-magic','UTF8')),'hex')) THEN RAISE EXCEPTION 'Magic conversion failed'; END IF;
 IF (SELECT COUNT(*) FROM refresh_tokens WHERE revoked=false) <> 1 THEN RAISE EXCEPTION 'Active token cleanup failed'; END IF;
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
SELECT 'PASS: academic preservation, role checks, token conversion, email uniqueness, restricted deletion, single active refresh token';
ROLLBACK;
"""
sql = "BEGIN; CREATE SCHEMA " + schema + "; SET LOCAL search_path TO " + schema + ", public;\n"
for name in ["V1__create_academic_schema.sql", "V2__create_iam_tables.sql"]:
    sql += (migrations / name).read_text(encoding="utf-8") + "\n"
sql += seed + (migrations / "V3__harden_iam_security.sql").read_text(encoding="utf-8") + checks
command = ["psql", "-X", "-w", "-h", os.environ.get("PGHOST", "localhost"), "-p", os.environ.get("PGPORT", "5432"),
           "-U", os.environ.get("PGUSER", os.environ.get("DB_USERNAME", "postgres")),
           "-d", os.environ.get("PGDATABASE", "postgres"), "-v", "ON_ERROR_STOP=1", "-q"]
result = subprocess.run(command, input=sql, text=True, env=env, capture_output=True, timeout=30)
print(result.stdout, end="")
print(result.stderr, end="")
raise SystemExit(result.returncode)
