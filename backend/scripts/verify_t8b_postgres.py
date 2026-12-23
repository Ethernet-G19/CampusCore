#!/usr/bin/env python3
"""Verify T8B in a new private PostgreSQL cluster. Never connects to an existing cluster.

Example: python3 scripts/verify_t8b_postgres.py --pg-bin /path/to/postgresql/bin
The stopped cluster and test log remain under /tmp for inspection. No Flyway clean/repair.
"""
import argparse
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess
import tempfile
import uuid


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pg-bin", type=Path, help="PostgreSQL bin directory (initdb, pg_ctl, createdb)")
    parser.add_argument("--test", help="Optional Maven test selector; default runs the full suite and packages the JAR")
    args = parser.parse_args()
    backend = Path(__file__).resolve().parents[1]
    pgbin = args.pg_bin
    if pgbin is None:
        found = shutil.which("initdb")
        if not found:
            parser.error("Supply --pg-bin or add PostgreSQL binaries to PATH")
        pgbin = Path(found).resolve().parent
    for name in ("initdb", "pg_ctl", "createdb"):
        if not (pgbin / name).is_file():
            parser.error(f"Missing PostgreSQL executable: {name}")
    maven = shutil.which("mvn")
    if not maven:
        parser.error("Maven must be available on PATH")
    work = Path(tempfile.mkdtemp(prefix="campuscore-t8b-", dir="/tmp")).resolve()
    data = work / "postgres-data"
    password = secrets.token_urlsafe(32)
    password_file = work / "initdb-password"
    password_file.write_text(password)
    password_file.chmod(0o600)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    database = "campuscore_t8b_" + uuid.uuid4().hex + "_test"
    env = os.environ.copy()
    # No inherited datasource configuration is used by T8B tests; other database suites stay disabled.
    env.update({"PGPASSWORD": password, "T8B_POSTGRES_TESTS": "true", "IAM_INTEGRATION_TESTS": "false",
                "NOTICEBOARD_POSTGRES_TESTS": "false", "T8B_TEST_DB_URL": f"jdbc:postgresql://127.0.0.1:{port}/{database}",
                "T8B_TEST_DB_USERNAME": "t8b_runner", "T8B_TEST_DB_PASSWORD": password,
                "T8B_TEST_PGDATA": str(data)})
    started = False
    log = work / "verification.log"
    try:
        with log.open("w") as output:
            subprocess.run([str(pgbin / "initdb"), "-D", str(data), "-U", "t8b_runner", "--auth-local=trust",
                            "--auth-host=scram-sha-256", "--pwfile", str(password_file), "--no-locale", "--encoding=UTF8"],
                           check=True, stdout=output, stderr=subprocess.STDOUT)
            password_file.unlink()
            subprocess.run([str(pgbin / "pg_ctl"), "-D", str(data), "-l", str(work / "postgres.log"),
                            "-o", f"-h 127.0.0.1 -p {port} -k {work}", "-w", "start"], check=True, stdout=output, stderr=subprocess.STDOUT)
            started = True
            subprocess.run([str(pgbin / "createdb"), "-h", "127.0.0.1", "-p", str(port), "-U", "t8b_runner", database],
                           env=env, check=True, stdout=output, stderr=subprocess.STDOUT)
            (data / "t8b-disposable-database").write_text(database)
            print(f"New disposable T8B database: {database}; private cluster: {data}", flush=True)
            command = [maven, "-B", "-ntp"]
            command += [f"-Dtest={args.test}", "test"] if args.test else ["package"]
            result = subprocess.run(command, cwd=backend, env=env, stdout=output, stderr=subprocess.STDOUT)
        lines = log.read_text().splitlines()
        for line in lines:
            if "Tests run:" in line or "BUILD SUCCESS" in line or "BUILD FAILURE" in line or line.startswith("[ERROR]"):
                print(line)
        if result.returncode:
            print("\n".join(lines[-35:]))
        print(f"Verification log: {log}")
        return result.returncode
    finally:
        if started:
            subprocess.run([str(pgbin / "pg_ctl"), "-D", str(data), "-m", "fast", "-w", "stop"], check=True)
            print("Stopped the disposable PostgreSQL cluster; data retained for inspection.")


if __name__ == "__main__":
    raise SystemExit(main())
