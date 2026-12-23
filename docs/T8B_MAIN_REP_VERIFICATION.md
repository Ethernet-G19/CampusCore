# Main Rep booking review — December 18, 2026

Verified from the T8B worktree on top of `d939c8f795b2e931a57fdd17393a060b84bf7506` for PR #51. The December 16 result of 833 passes describes the previous permission matrix.

## Authorization and data boundary

| Role | Facility creation/editing | Pending queue, approval and rejection | Browse/request | Cancellation |
| --- | --- | --- | --- | --- |
| SYSTEM_ADMIN | Global | Global, including own | Global | Own eligible bookings |
| FACULTY_ADMIN | Own faculty | Own faculty, including own | Own faculty | Own eligible bookings |
| MAIN_REP | Denied | Others’ requests for facilities anywhere in own faculty | Own faculty | Own eligible bookings |
| SUB_REP | Denied | Denied | Own faculty | Own eligible bookings |
| STUDENT | Denied | Denied | Own faculty | Own eligible bookings |

The three review endpoints use the current database account. A Main Rep must have a faculty, a degree belonging to that faculty, and a batch belonging to that degree. The *facility* determines scope. The requester can belong to a different degree or batch. Missing or inconsistent reviewer assignments return 403. A valid scoped reviewer gets 404 for a foreign booking. The pending query omits the Main Rep’s own requests. Both decision paths independently compare requester and actor IDs after the facility and booking locks, before checking status or writing audit fields. My Bookings and owner cancellation still include eligible personal requests.

Requester display names remain confined to authorized queue responses. The browser session supplies role and faculty for presenting the tab. Spring performs the full assignment check on each read or decision. A malformed assignment with a populated faculty can therefore show a tab whose request returns a safe 403. The existing API and token contracts, refresh coordinator, master shell and PostgreSQL exclusion constraint are preserved.

## Independent results

| Executed suite | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Maven package, including 79 booking, 4 IAM and 25 Noticeboard PostgreSQL cases | 406 | 0 | 0 |
| Frontend unit and production Chromium fixture UI (239 + 55) | 294 | 0 | 0 |
| Chromium → production Next → Spring → PostgreSQL booking checks | 86 | 0 | 0 |
| Workspace live regression | 31 | 0 | 0 |
| Noticeboard live regression | 23 | 0 | 0 |
| Python demo-seeder isolation tests | 5 | 0 | 0 |
| **Total** | **845** | **0** | **0** |

TypeScript, ESLint, the Next production build and executable JAR packaging passed. The IAM workflow exercised real browser sign-in, renewal, invitation registration and logout. The prior demo smoke checks are not included. Existing demo accounts and databases were not used.

The PostgreSQL suite creates the Main Rep and requester in different degrees and batches in the same faculty. It exercises both decisions, malformed assignments, self-review, administrator self-review, cross-faculty lookup, and management denial. Five simultaneous Main Rep/faculty-admin overlap races each require one 200, one safe 409, one approved row and one pending row. Separate direct-SQL tests exercise V8 enforcement. Invalid assignment and self-review tests check pending status and empty reviewer/timestamp after denial.

Each of 320, 375, 768, 1024, 1280, 1440 and 1920px was exercised with a real Main Rep login, visible requester name, responsive queue controls and a decision persisted to PostgreSQL. Approve and Reject alternate across widths. This is Chromium viewport coverage.

## Local reproduction

From CampusCore-T8B with the repository Java/Maven, PostgreSQL and Node toolchains:

1. Run `npm ci` in `frontend`. Set `PLAYWRIGHT_MODULE` to an installed playwright-core module and `PLAYWRIGHT_EXECUTABLE_PATH` to its compatible local Chromium executable.
2. From the repository root run `python3 backend/scripts/verify_t8b_fullstack.py prepare --pg-bin /absolute/path/to/postgresql/bin`. Save its newly generated PRIVATE_STATE path as `STATE`. The temporary cluster is required by the booking test database safety guard. Use fresh databases for every suite.
3. Run the helper's `build --state "$STATE"` and `regressions --state "$STATE"` actions. The latter creates dedicated booking, IAM and Noticeboard databases and runs Maven package. For the additional IAM browser workflow, pass `IAM_NEXT_INTEGRATION=true`, `IAM_BROWSER_TESTS=true`, a private writable `IAM_TEST_FIXTURE_PATH`, `IAM_PLAYWRIGHT_MODULE` and `IAM_BROWSER_EXECUTABLE` in the Maven child environment. The helper filters inherited environment variables.
4. From `frontend` run `node node_modules/typescript/bin/tsc --noEmit --incremental false`, `npm run lint` and `node --test tests/*.test.mjs`. From the root run the helper's `start` and `browser` actions with the same new state. The browser test retains its JSON report and seven queue screenshots in the state's sibling `evidence/` directory.
5. In `frontend` run `node --test tests/workspace-live.integration.mjs` with `T8A_LIVE_TESTS=true`, and `node tests/notice-live.integration.mjs` with `NOTICEBOARD_LIVE_TESTS=true` and an unused `NOTICEBOARD_LIVE_DB=campuscore_noticeboard_live_<unique>_test`. Supply the private cluster's port, binary directory, bootstrap user and generated password under each runner's respective `T8A_PG_*` or `NOTICEBOARD_PG_*` variables without printing credentials. Each runner creates its own database. Run `python3 -m unittest discover -s backend/scripts -p test_seed_t8b_demo.py` from the root.
6. Stop only that run's processes and cluster with the helper's `stop --state "$STATE"`. Keep evidence and credentials outside Git.

On this machine the exact orchestration used for the additional IAM/workspace/Noticeboard flags is retained under ignored `backend/target/t8b-review/{backend,extra}.py`. Those run-specific paths must be replaced with a freshly prepared state for a subsequent run.

**Evidence from this run:** `/private/tmp/campuscore-t8b-live-xjgl6ke2/evidence/fullstack-ba4b75eb.json`, `main-rep-review-{width}.png` in the same directory, backend `regressions-7eb00af2.log` and workspace/Noticeboard logs beside the evidence directory. Frontend build and suite logs are under `backend/target/t8b-review/`.

## Migration dependencies

This change adds no schema objects. Booking uses V1–V5 and V8. PostgreSQL 18.6 emitted the existing Flyway warning (tested through PostgreSQL 17). Deployment still needs btree_gist available and suitable migration privileges. T6 V6/V6.5 and T7 V7 require a coordinated rollout for databases already at V8 and updates to combined-history expectations. The locally tracked T10 revision b435a01 uses V10, superseding the V6 filename in the December 16 audit. Confirm deployment history with the coordinator before combining branches. T6's Noticeboard/refresh client and the separate Academic Administration API issue remain independent integration work.

## Files in the review diff

| File | Purpose |
| --- | --- |
| `backend/src/main/java/com/campuscore/backend/config/SecurityConfig.java` | Permit Main Reps on the three review endpoints. |
| `backend/src/main/java/com/campuscore/backend/service/BookingAccessPolicy.java` | Separate reviewer and facility-manager guards and validate reviewer assignments. |
| `backend/src/main/java/com/campuscore/backend/repository/FacilityBookingRepository.java` | Query pending rows for other requesters by facility faculty. |
| `backend/src/main/java/com/campuscore/backend/service/BookingService.java` | Select the scoped queue and deny both self-decisions on the locked row. |
| `backend/src/test/java/com/campuscore/backend/integration/FacilityBookingPostgresIntegrationTest.java` | Verify REST/service decisions, identities, persisted audit fields, admin behavior, privacy and the mixed-reviewer race. |
| `frontend/src/lib/booking-contract.ts` | Derive review affordance from the session role and faculty. |
| `frontend/src/lib/booking-proxy.ts` | Allowlist safe messages for the separate manager and reviewer decisions. |
| `frontend/src/components/bookings/BookingsWorkspace.tsx` | Explain Main Rep review scope and the empty queue in the existing responsive workspace. |
| `frontend/tests/booking.test.mjs` | Verify updated session-based review eligibility. |
| `frontend/tests/booking-ui.test.mjs` | Update reviewer fixtures, per-role tab checks and Main Rep empty-state coverage. |
| `frontend/tests/booking-live.integration.mjs` | Exercise self-exclusion, management denial and persisted Main Rep decisions at seven widths. |
| `backend/T8B_TESTING.md` | Update role matrix, review API behavior and scope. |
| `frontend/BOOKINGS_UI.md` | Describe the queue and link the current verification. |
| `docs/T8B_MASTER_INTEGRATION_VERIFICATION.md` | Identify the historical baseline and link this record. |
| `docs/T8B_MAIN_REP_VERIFICATION.md` | Record this change, suite results, reproduction, evidence and outstanding dependencies. |
