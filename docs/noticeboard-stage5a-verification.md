# Ticket 5 — Stage 5A live verification

Verified on 28 October 2026, branch `feature/ticket-5-noticeboard`.

This is the historical record of the completed Stage 5A live run. The subsequent
Stage 5B.1 corrections change fixture-based browser synchronization, portable
temporary output paths and documentation only. They do not rerun live database
tests or change any acceptance result or test count recorded here.

## Environment and safety

- PostgreSQL 18.6 from Postgres.app, exclusively `127.0.0.1:5432`.
- Final live database: `campuscore_noticeboard_live_r2_test`, schema `public`.
- First diagnostic run: `campuscore_noticeboard_live_test`, retained unchanged after that run.
- Both names were checked before creation. The runner refuses any existing database.
- The earlier `campuscore_noticeboard_review_test` was inspected, not reused for writes.
- Existing loopback trust authentication was confirmed. No database password was
  invented and no database privileges, system configuration, application config
  files or existing migrations were changed.
- Spring Boot ran its real main class with Java 25 and the cached runtime
  classpath, excluding test classes. Production Next.js ran on a separate local
  port, forwarding to that actual Spring process. Both processes stopped afterward.
- A random signing key was passed privately to both processes. Passwords and
  invitation secrets were random, in memory, and absent from repository files.
- Two initial invitation records bootstrapped the first System Admin and an
  unassigned Student in the new database. All user creation/password hashing used
  the real registration API. Remaining users used the real authorized invitation
  APIs and an actual local SMTP receiver; no email left the machine.
- There were no HTTP mocks, fabricated JWTs or authentication bypasses in this run.
  Tokens came from actual Spring registration/login/refresh operations.
- No database, schema or table was dropped/truncated/reset. No existing review or
  development records were updated. Test databases and their records remain.

## Startup and migrations

Backend and frontend startup succeeded. Hibernate used `ddl-auto=validate`,
Flyway cleaning and automatic baselining were disabled, and migration validation
was enabled with target version 5. Flyway actually applied V1 through V5 in the
fresh database. Independent SQL inspection confirmed:

| Version | Script | Checksum | Success |
| --- | --- | ---: | --- |
| 1 | V1__create_academic_schema.sql | -1752227099 | true |
| 2 | V2__create_iam_tables.sql | 103586473 | true |
| 3 | V3__harden_iam_security.sql | 747168272 | true |
| 4 | V4__rename_iam_token_columns.sql | 478445637 | true |
| 5 | V5__create_notices_table.sql | -1615690872 | true |

The `notices` table has validated category, audience and cross-field constraints.
The cross-field constraint requires FACULTY with a faculty ID, or GENERAL with a
null faculty ID, matching the Java validation. Applied migrations were preserved.

The separate PostgreSQL regression run created and retained only schema
`noticeboard_test_ec8f5385671840638c1a6c2e9ad19837` within the final test database.
Its fixture writes rolled back. It also applied V1–V5 and verified PostgreSQL
constraint rejection and stored author identity independently of the browser run.

## Real accounts used

No credentials are included below.

| Test identity | Role | Faculty |
| --- | --- | --- |
| system_admin | SYSTEM_ADMIN | None |
| faculty_admin_a | FACULTY_ADMIN | Live A 32fd0229 |
| faculty_admin_b | FACULTY_ADMIN | Live B 32fd0229 |
| main_rep | MAIN_REP | Live A 32fd0229 |
| sub_rep | SUB_REP | Live A 32fd0229 |
| student | STUDENT | Live A 32fd0229 |
| no_faculty | STUDENT | None |

The Sub Rep account was first registered as a Student, then promoted through the
existing invitation flow using its current password. Each account also signed
in through the actual browser login page.

## Acceptance results

All results below are from the final live browser/HTTP run against real Spring
and PostgreSQL. The separate fixture-based UI suite is reported afterward.

| # | Acceptance check | Result |
| --- | --- | --- |
| 1 | System Admin publishes GENERAL | PASS |
| 2 | System Admin selects a real faculty and publishes FACULTY | PASS |
| 3 | Faculty Admin publishes to assigned faculty | PASS |
| 4 | Cross-faculty publication is forbidden | PASS |
| 5 | MAIN_REP, SUB_REP and STUDENT cannot publish | PASS |
| 6 | Unauthenticated protected APIs return 401 | PASS |
| 7 | GENERAL is visible to all five roles | PASS |
| 8 | Faculty isolation, with System Admin able to read all | PASS |
| 9 | Unassigned Student sees GENERAL only | PASS |
| 10 | Both category tabs retrieve correct notices | PASS |
| 11 | Browser publications create PostgreSQL records | PASS |
| 12 | Published notice appears in the feed | PASS |
| 13 | Page reload retrieves the saved notice | PASS |
| 14 | Displayed author matches the authenticated publisher | PASS |
| 15 | Faculty options come from real authorized records | PASS |
| 16 | Client role/faculty/identity parameters cannot change session context | PASS |
| 17 | Real expiration, refresh rotation and protected-navigation recovery | PASS |
| 18 | Cross-origin POST fails; same-origin publication works | PASS |

Five additional live checks passed: migrations/constraints; desktop and mobile
academic navigation; unknown-faculty/invalid-scope/client-author validation at
the Next/Spring boundary; newest-first ordering; and credential exposure checks.
The Next route rejects invalid field combinations and author fields before
forwarding, while an unknown valid faculty UUID reaches Spring and returns 404.
The PostgreSQL regression suite separately tests Spring's own audience validation
and author assignment even when client author/timestamp fields are supplied.

For expiration testing the backend issued real 20-second access JWTs using its
existing expiration setting. The test waited for actual expiration, observed
the real refresh request, confirmed cookie rotation and replay rejection, then
verified protected navigation with only the valid refresh cookie. Application
expiry defaults and authentication code were not changed.

Public Next JSON contained only the intended notice/context fields. Authentication
cookies were HttpOnly and Secure. No credentials were found in tested public
responses, browser storage or application logs. No JWT was stored in localStorage.

## Confirmed saved notices

The final database retains 7 users, 2 faculties and these 4 notices. They were
published through the browser, retrieved through the real API and independently
confirmed using read-only SQL. IDs are database-generated, not fixtures.

| Notice ID | Title | Category | Audience | Author |
| --- | --- | --- | --- | --- |
| 91f3d570-218c-4647-98f6-2c0a146a0d8c | 32fd0229 general academic | ACADEMIC | GENERAL | Live system admin |
| 3765e9ce-8b3c-4da9-8843-1f98d5df0429 | 32fd0229 faculty B life | CAMPUS_LIFE | Faculty B | Live system admin |
| d3324a12-c0fa-4bbd-8bfa-9843355f6a89 | 32fd0229 faculty A academic | ACADEMIC | Faculty A | Live faculty admin a |
| db60c337-55a2-4fc6-b444-995da18c6142 | 32fd0229 general life | CAMPUS_LIFE | GENERAL | Live system admin |

## Defect and correction

The first live run exposed a missing Noticeboard link in academic administration.
`frontend/src/components/layout/Sidebar.tsx` now adds that link and closes the
mobile menu when selected. Existing academic tabs and services are preserved.
The live navigation regression failed before the fix and passed afterward at
desktop and mobile widths, including return navigation to academic administration.
Academic CRUD integration itself is outside this Ticket 5 acceptance run.

The first run also exposed a test-runner error: it treated the initial expired-JWT
401 as the publication outcome before the existing refresh/retry completed.
The runner now waits for the final POST response. This required no authentication
or Notice API change. The first diagnostic run finished with 18 checks passed
and 5 failed, including subsequent failures caused by that premature assertion.
The corrected repeat used a new database and passed all 23 checks.

## Final quality results

| Suite | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Backend focused Noticeboard/session/auth/security/safety tests | 109 | 0 | 0 |
| Real PostgreSQL regression cases | 25 | 0 | 0 |
| Frontend authentication/API/context tests | 119 | 0 | 0 |
| Chromium UI regression cases (HTTP fixture server) | 25 | 0 | 0 |
| Real browser -> Next -> Spring -> PostgreSQL acceptance checks | 23 | 0 | 0 |
| Total final cases/checks | 301 | 0 | 0 |

Backend compilation, frontend TypeScript, lint, production build and Git whitespace
checks passed. The browser regression widths were 320, 375, 768 and 1440 pixels.
The legacy IAM integration test with schema-dropping cleanup was not enabled.

Offline executable-JAR packaging could not resolve uncached Maven packaging
plugin dependencies (`file-management`, `maven-archiver`, `plexus-archiver`).
Compilation succeeded; the actual Spring main class ran from cached dependencies.
This is a local offline-cache limitation, not a passing JAR packaging claim.
Normal connected CI should run its usual packaging check before merge.

Flyway warns that PostgreSQL 18.6 is newer than its tested support through 17.
The migrations, schema validation, constraints and tests nevertheless succeeded.

## Repeat the live run safely

The runner is `frontend/tests/notice-live.integration.mjs`. Read its safety guards
before use. Run from `frontend`, after building Next and compiling/package-building
the backend. Supply an installed Playwright Core module and Chromium executable.
The default backend launch expects `backend/target/backend-0.0.1-SNAPSHOT.jar`.
An existing runtime classpath file may instead be supplied using
`NOTICEBOARD_BACKEND_CLASSPATH_FILE`; it must exclude test classes.

```sh
NOTICEBOARD_LIVE_TESTS=true \
NOTICEBOARD_LIVE_DB=campuscore_noticeboard_live_CHOOSE_UNUSED_SUFFIX_test \
PLAYWRIGHT_MODULE="<installed playwright-core path>" \
PLAYWRIGHT_EXECUTABLE_PATH="<installed Chromium executable>" \
node tests/notice-live.integration.mjs
```

Replace the suffix with lowercase letters/digits and choose an unused name.
The script requires the locally confirmed passwordless PostgreSQL role, defaults
to the current OS username, and never guesses a database password. Another
credential setup needs a deliberate review rather than silently changing local
PostgreSQL authentication. No installation is performed by the runner.

The historical Stage 5A diagnostics and credential-free JSON report were written
under `/private/tmp/campuscore-stage5a-*` on the verification machine. The updated
runner writes `campuscore-stage5a-*` files inside Node's `os.tmpdir()` so future
runs also support other operating systems. Output stays outside Git, retains
credential redaction and uses the existing restrictive file modes. Both test
databases remain; do not reset them to rerun the test. There is no automatic
deletion or cleanup SQL. Stage 5B.1 does not execute this database-writing runner.

## Readiness

Ticket 5 is ready for Stage 5B review, commit preparation and a pull request.
No failing Noticeboard acceptance check remains. JAR packaging still needs the
normal connected build environment. No commit, push or merge was performed.
