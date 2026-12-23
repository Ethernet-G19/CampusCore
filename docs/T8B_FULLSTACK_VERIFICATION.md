# T8B final integration verification — December 2, 2026

**Current: [T8A–T8B master integration — December 16, 2026](T8B_MASTER_INTEGRATION_VERIFICATION.md).**
398 backend, 239 frontend unit, 54 fixture UI, 79 real booking full-stack,
31 workspace and 23 Noticeboard checks passed with zero failures/skips.
The shared shell is now integrated; earlier implementation/environment statements
below are historical. Use the current report for the running review URL.

[Latest UI refinements and user-reported manual QA — December 7, 2026](T8B_UI_REFINEMENT_VERIFICATION.md)
records 398 backend, 215 frontend unit, 54 browser and 43 real full-stack passes,
with no skips, plus separate demonstration data. Earlier results below are historical.

Verified branch: `feature/ticket-8-facility-booking`, starting HEAD
`743c4ca715a0c0e3dfde6dcc7d4c5ebd5c122822`. Existing uncommitted T8B work was
preserved. Verification used a temporary copy of that worktree because the active
workspace is the separate T8A worktree. No T8A source, existing database, migration,
dependency manifest or production security setting was changed. No commit, push,
merge, Flyway clean or repair was performed.

## Results

| Verification | Passed | Failed/errors | Skipped |
| --- | ---: | ---: | ---: |
| Full backend suite and executable JAR packaging | 396 | 0 | 0 |
| Included: T8B PostgreSQL integration cases | 69 | 0 | 0 |
| Included: existing IAM PostgreSQL cases | 4 | 0 | 0 |
| Included: existing Noticeboard PostgreSQL cases | 25 | 0 | 0 |
| Frontend auth, Noticeboard, context and booking unit tests | 199 | 0 | 0 |
| Existing production Chromium fixture regressions | 49 | 0 | 0 |
| **Real full-stack Chromium checks, without an HTTP fixture** | **40** | **0** | **0** |

TypeScript (`tsc --noEmit`), ESLint (no warnings), Next.js production build, backend
compilation and JAR packaging passed. The 69/4/25 rows are subsets of 396, not
additional tests. The previous 17 skipped method/class descriptors correspond to
4 IAM cases and 25 expanded Noticeboard cases when parameterized tests execute;
all 29 ran successfully. There are no remaining skipped database suites in this run.
The 49 fixture regressions remain separate from the 40 actual full-stack checks.

## Actual stack and evidence

The application remains running for local manual review:

- Login: <http://localhost:3108/auth/login>
- Bookings after login: <http://localhost:3108/dashboard/bookings>
- Actual Spring Boot backend: `http://127.0.0.1:8188`
- PostgreSQL 18.6: a new private cluster, loopback port 56583.
- Application database: `campuscore_t8b_live_3612c9e0b4644949872305fa785994f0_test`.
- Source/build checkout: `/private/tmp/campuscore-t8b-fullstack`.

Both applications use the same generated Base64 JWT key. Spring runs the packaged
JAR, validates the schema, and migrates only the new application database using
`t8b_migrator`, a non-superuser without CREATEDB or CREATEROLE. Next runs its
production build. Legacy academic API rewrites also target the dedicated backend.
All services bind to loopback. Mail is delivered to a private local SMTP sink;
no external mail service or real recipient is used.

Seven initial synthetic accounts cover all five roles and two faculties. Each
run adds a student through the real invitation/activation regression; after the
successful final rerun there are nine synthetic users. Initial
invitation **hashes** are inserted only to bootstrap the empty isolated database;
the real AuthService redeems invitations, hashes passwords, and issues tokens.
Tests do not fabricate JWTs, intercept browser routes, substitute HTTP responses,
disable authorization, or insert booking outcomes directly into PostgreSQL.

The owner-only runtime directory is
`/private/tmp/campuscore-t8b-live-fhq80t6p`. Safe evidence inside it:

| Artifact | Evidence |
| --- | --- |
| `evidence/fullstack-bec8fd65.json` | Latest 40 named checks, result counts and 200 recorded fetch exchanges (method/path/status only) |
| `evidence/database-audit.json` | Version, successful migration history, extension, role privileges and persisted status counts |
| `evidence/bookings-{320,375,768,1440}.png` | Actual authenticated catalogue at four viewport widths |
| `evidence/request-{320,375,768,1440}.png` | Actual booking request dialog at the same widths |
| `regressions-829c4a13.log` | Complete successful 396-case backend run |
| `frontend-unit.log`, `frontend-browser-regression.log` | Successful 199/49 regression summaries |
| `frontend-fullstack-rerun.log` | Successful final 40-check rerun, including viewport-bound modal assertions |
| `backend.log`, `frontend.log` | Running application startup/runtime logs, retained privately |

Screenshots contain synthetic data only. Evidence paths are local and temporary;
they are not portable CI artifact URLs. Runtime state, fixture passwords, mail
messages, logs and dependency/build outputs are not copied into the repository.

For manual login, privately open
`/private/tmp/campuscore-t8b-live-fhq80t6p/manual-logins.txt` (mode 0600, parent 0700).
Use `student.a@t8b.test` for the requester experience or
`faculty.admin.a@t8b.test` for the Computing approval queue. It also lists system,
Science faculty administrator, MAIN_REP, SUB_REP and Science student logins.
Use a separate browser profile/private window when comparing roles. Login follows
the existing role landing page; then open the bookings URL. Keep generated
passwords local; do not paste them into chat, tickets or source control.

## Coverage and observed persistence

| Area | Actual verified behavior |
| --- | --- |
| IAM | Wrong password rejected; seven browser password logins; authenticated cookie APIs; production cookies HttpOnly and Secure; login response excludes JWTs; refresh rotation and old-refresh replay rejection; logout and protected-page redirect |
| Academic/IAM regression | Real faculties/degrees/batches; representative-issued student invitation through actual local SMTP; browser activation removes token from URL and requires subsequent login |
| Management | SYSTEM_ADMIN creates/edits globally; FACULTY_ADMIN creates/edits own faculty; persisted capacity asserted directly in SQL |
| Permissions | MAIN_REP, SUB_REP and STUDENT denied create/edit/review/queue; their UI exposes no approval queue; faculty administrator denied foreign management/review |
| Faculty scope | Own catalogue only; foreign availability and requests return 404 for faculty admin, representatives and student; cross-faculty ownership does not bypass scope |
| Workflow | Browser request modal creates PENDING; page reload preserves it; faculty-admin UI approval and system-admin UI rejection; terminal transition returns 409; representatives request/cancel their own bookings |
| Cancellation | Global administrator and same-faculty non-owner denied; foreign user denied; owner confirms in UI; CANCELLED survives reload and SQL assertion |
| Availability/conflicts | Approved absolute interval appears in day availability; overlapping request returns safe 409 and retains draft |
| Concurrency | Simultaneous approvals through real browser-origin Next proxies produce one 200 and one 409; SQL verifies exactly one APPROVED |
| Adjacent intervals | Two back-to-back approvals succeed and both persist; SQL finds zero overlapping approved rows |
| Noticeboard regression | Actual publication/read/UI, representative publish denial and cross-faculty isolation |
| Responsive layout | Catalogue and modal fit 320/375/768/1440 widths without horizontal overflow; all eight screenshots captured and desktop/mobile reviewed |

Facility management is exercised through authenticated same-origin browser API
requests; management forms are outside the existing booking UI scope. Request,
cancellation, approval and rejection use the actual UI controls. The 69 backend
PostgreSQL cases additionally cover repeated approval races, direct concurrent SQL,
row locking, same-booking competing transitions, stale authority, timestamps and
time-zone edges. After two successful 40-check live runs, SQL showed 6 APPROVED,
6 CANCELLED, 2 PENDING and 2 REJECTED, with no overlapping approved intervals. Users have BCrypt
passwords; persisted refresh tokens contain hashes.

## Review findings and fixes

No additional critical production security, scope or concurrency defect was
reproduced in this phase. Existing backend/service security and proxy cookie
protections passed actual requests rather than relying on frontend role hiding.

The first enabled Noticeboard suite failed startup with Hibernate's
`missing table [facilities]`: its test-only Flyway target was still V5 while the
shared application entity model now includes V8 facilities/bookings. Updated that
test's target and expected successful migration inventory to `1,2,3,4,5,8`, and
renamed its migration assertion. All 25 Noticeboard cases then passed in a new
isolated database, followed by the full successful backend suite. No applied
migration or Noticeboard production behavior was changed.

New reproduction files:

- `backend/scripts/verify_t8b_fullstack.py`: private cluster/database creation,
  explicit opt-in regression environments, dedicated builds/processes, local SMTP,
  recorded process ownership and safe shutdown.
- `frontend/tests/booking-live.integration.mjs`: explicit isolated runtime required;
  actual database-directory/marker checks; real credentials and browser requests;
  credential-redacted evidence; independent SQL persistence assertions.

Existing checkpoint reports link here. All prior migrations are byte-identical
to the starting worktree. V8 remains the previously approved migration; no new
number was introduced.

## PostgreSQL deployment prerequisites

Local PostgreSQL 18.6 installed `btree_gist` 1.8. In a **separate newly created
permission-test database**, the unprivileged application role could not install it;
the non-superuser database owner could. Actual application migration also succeeded
as the non-superuser owner. Migration history is `1,2,3,4,5,8`, all successful, and
`ex_facility_bookings_approved_overlap` exists as a PostgreSQL exclusion constraint.

Before target deployment, its PostgreSQL installation must provide `btree_gist`,
and the migration role must be allowed to install it in the target database (or an
authorized DBA must preinstall it). The role also needs the normal schema/table/
index creation privileges. Local success does not establish privileges on a hosted
or shared target. No such target was contacted. Deployment privilege verification
remains an environment prerequisite.

The unchanged Flyway version logged:

> Flyway upgrade recommended: PostgreSQL 18.6 is newer than this version of Flyway and support has not been tested. The latest supported version of PostgreSQL is 17.

Fresh local migrations and all PostgreSQL tests passed despite this warning.
No Flyway/PostgreSQL dependency upgrade was made, and this run does not certify a
production PostgreSQL 18 deployment or an upgrade of existing data.

## Figma comparison and remaining scope

Reviewed the existing CampusCore file, including
[desktop catalogue (399:1117)](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=399-1117),
[desktop request (399:1353)](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=399-1353),
[mobile catalogue (454:454)](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=454-454)
and [mobile request (454:642)](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=454-642).
Navy/cyan styling and rounded surfaces are broadly consistent; this is not a
pixel-identical implementation of those screens.

| Design discrepancy | Current scope/decision |
| --- | --- |
| Shared desktop shell and compact mobile composition | Standalone navigation retained; integration into unmerged T8A is explicitly deferred |
| Desktop recent activity and cyan “at a glance” slot summary; mobile date/slot chips | Current page uses facility cards, a date input and accurate approved busy ranges; it does not invent a slot duration or availability count |
| Full-page mobile form and dedicated confirmation view | Current accessible native modal and inline result messages |
| Batch/degree audience, attachments, attendees/additional notes | Absent from agreed booking DTO/MVP; not added during verification |
| Decorative assets, exact spacing and screen composition | Not fully matched; responsive functional layouts verified independently |
| Representative approval copy/screens | Conflicts with the confirmed RBAC. MAIN_REP/SUB_REP remain unable to approve/reject; only system/faculty administrators receive review authority |

The older [Main Rep approvals design](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=454-3042)
and [Sub Rep approvals design](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=454-5308)
do not override team-approved backend authorization. No team decision is needed to
retain the already-confirmed role rules. Shared-shell integration and any expansion
of the booking contract remain future work. No functional integration blocker was
found for the standalone T8B MVP.

## Reproduce safely

Use Java 25 (the current POM toolchain), Maven, Python 3, PostgreSQL binaries with
`btree_gist`, the locked frontend dependencies (`npm ci`), Playwright Core and a
compatible installed Chromium. Do not point any command at an existing database.
From the repository root, create a **new** private runtime:

```sh
python3 backend/scripts/verify_t8b_fullstack.py prepare --pg-bin /path/to/postgresql/bin
```

Use the printed `PRIVATE_STATE` path for subsequent commands. It references only
new private databases and contains generated secrets; do not display its contents.
Replace `/private/tmp/campuscore-t8b-live-NEW/state.json` below with that path:

```sh
python3 backend/scripts/verify_t8b_fullstack.py regressions --state /private/tmp/campuscore-t8b-live-NEW/state.json
python3 backend/scripts/verify_t8b_fullstack.py build --state /private/tmp/campuscore-t8b-live-NEW/state.json
python3 backend/scripts/verify_t8b_fullstack.py start --state /private/tmp/campuscore-t8b-live-NEW/state.json
PLAYWRIGHT_MODULE=/absolute/path/to/playwright-core \
PLAYWRIGHT_EXECUTABLE_PATH=/absolute/path/to/chromium \
python3 backend/scripts/verify_t8b_fullstack.py browser --state /private/tmp/campuscore-t8b-live-NEW/state.json
```

`regressions` creates three distinct new databases for T8B, IAM and Noticeboard;
it does not use any configured developer/test database. The build pins public API
requests to `/api/v1` and rewrites them to the selected private backend. Preferred
ports 3108/8188 fall back to free loopback ports; `start` prints the actual URL.
The browser runner fails if private markers/server identity do not match and
keeps generated passwords in owner-only files. It can rerun against its own
fixtures, using new rooms/purposes per run.

When finished with manual review, stop **this run only**:

```sh
python3 /private/tmp/campuscore-t8b-fullstack/backend/scripts/verify_t8b_fullstack.py stop \
  --state /private/tmp/campuscore-t8b-live-fhq80t6p/state.json
```

The helper checks recorded process paths before signaling them and stops only the
recorded private PostgreSQL data directory. It never drops an existing database,
uses Flyway clean/repair or deletes the retained evidence directory.
