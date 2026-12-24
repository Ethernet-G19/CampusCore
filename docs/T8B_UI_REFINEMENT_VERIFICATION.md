# T8B UI refinements and manual QA — December 7, 2026

**Current: [T8A–T8B master integration — December 16, 2026](T8B_MASTER_INTEGRATION_VERIFICATION.md).**
398 backend, 239 frontend unit, 54 fixture UI, 79 real booking full-stack,
31 workspace and 23 Noticeboard checks passed with zero failures/skips.
The shared shell is now integrated; earlier implementation/environment statements
below are historical. Use the current report for the running review URL.

The final UI refinements preserve the approved RBAC, faculty and ownership checks,
transaction/locking behavior, PostgreSQL exclusion constraint, migrations, HttpOnly
cookie authentication and same-origin proxy architecture. T8A remains separate.
No dependencies, shared shell, applied migrations or unrelated files were changed.
No commit, push or merge was performed.

## Manual QA supplied by the user

The user reported that the following passed before this refinement phase:

| Manual scenario | Result |
| --- | --- |
| Student login | Passed |
| Facility browsing | Passed |
| Booking submission | Passed |
| My Bookings | Passed |
| Faculty Admin login | Passed |
| Approval queue | Passed |
| Expired booking validation | Passed |
| Successful booking approval | Passed |

These are user-reported findings, separate from the automated results below.
The refinements address the presentation and feedback issues identified after QA.

## Changes

- The page heading is **Facility Booking**. The catalogue uses existing CampusCore
  `BuildingLibraryIcon` and `UserGroupIcon` SVG components instead of a placeholder
  glyph. Icons are decorative and do not duplicate accessible labels.
- Booking cards have tighter spacing, a full-width two-column desktop grid,
  smaller headings and 44-pixel action targets. Mobile retains one column.
  Repetitive “Your booking”/“Request for review” captions are removed.
- Visible review actions are **Approve** and **Reject**; accessible names still
  identify the facility. Facility selection buttons are similarly concise with
  descriptive accessible names.
- Only the already-authorized, faculty-scoped pending-review endpoint adds the
  requester's first/last display name. Personal listings and mutation responses
  omit it. No email, contact data, student number or nested account object is added.
  The proxy additionally strips unsolicited display names outside the queue.
- Elapsed PENDING requests display **Expired pending** and an explanation. Approve
  is disabled, including when time passes while the queue is open; rejection stays
  available. This does not introduce a new database status or replace backend
  time validation. A click-time check supplements the one-second display timer.
- Validation, permission and not-found failures have no misleading Retry action.
  Conflict feedback offers a data refresh, not mutation replay. Temporary loading
  failures remain retryable; authentication failures link to sign-in. Interrupted
  mutations ask the user to refresh and check whether the change was saved.
- Fictional presentation data is maintained in `backend/demo/facility-booking.json`
  and seeded only into an explicitly marked, empty, dedicated demo database.
  It is independent of automated fixture factories and the previous QA database.

## Verification

| Verification | Passed | Failed/errors | Skipped |
| --- | ---: | ---: | ---: |
| Backend JUnit suite and JAR packaging | 398 | 0 | 0 |
| Included: booking PostgreSQL integration | 71 | 0 | 0 |
| Included: IAM / Noticeboard PostgreSQL | 4 / 25 | 0 | 0 |
| Frontend auth, Noticeboard, context and booking unit tests | 215 | 0 | 0 |
| Production Chromium booking/Noticeboard regressions | 54 | 0 | 0 |
| Actual browser → Next → Spring → PostgreSQL checks | 43 | 0 | 0 |
| Demo-seeder isolation tests (Python) | 5 | 0 | 0 |
| Separate demonstration browser review | 4 | 0 | 0 |

The included backend rows are subsets of 398. TypeScript, ESLint, Next.js production
build and executable JAR packaging passed. The full-stack suite uses actual
services, password login, cookie refresh, and SQL persistence assertions. Its
43 checks include requester-name privacy, foreign-faculty exclusion, expired UI
controls, a direct expired-approval bypass returning 400, permitted rejection,
compact desktop geometry, overlap races and adjacent approvals. No HTTP fixture
substitutes for that suite. The separate 54-case browser suite uses controlled
HTTP fixtures for deterministic UI error/timing checks.

The Python tests reject an automated-fixture state, shared database name,
world-readable state, mismatched server data directory and nonempty demo target
before seeding. The real demo seeding exercises the positive path.

Test cluster: `/private/tmp/campuscore-t8b-live-uu851xod`.
Safe evidence includes `evidence/fullstack-520bdf43.json` (43 passes and 225 recorded
fetch exchanges), responsive screenshots, `my-bookings-desktop.png`, and
`regressions-5a6b04f1.log`. Frontend logs are `/private/tmp/t8b-polish-frontend.log`,
`/private/tmp/t8b-polish-browser.log` and `/private/tmp/t8b-polish-fullstack.log`.
These are local artifacts, not portable CI URLs, and contain no printed passwords.

## Separate demonstration environment

The refined application is left running for manual review:

- Login: <http://localhost:3108/auth/login>
- Bookings after sign-in: <http://localhost:3108/dashboard/bookings>
- Backend: loopback port 8188.
- Private persistent root:
  `/Users/senansenujaya/Library/Application Support/CampusCore/T8B-demo-20261207-08995153`.
- Private runtime within it: `campuscore-t8b-live-1d1359x6`.

Use `student@campuscore.demo.test` (Amal Perera) or
`faculty.admin@campuscore.demo.test` (Maya Perera). Generated passwords and all
seven role logins are in that runtime's owner-only `demo-logins.txt`; never paste
its contents into chat or commit it. Sign in again after the environment switch.
This is a distinct demo account set; the original seven QA accounts/passwords
remain in their preserved database and private fixture files.

Presentation data: two faculties, seven fictional users covering all five roles,
six realistic facilities and eight bookings. The Computing student has pending,
approved, rejected, cancelled and elapsed-pending examples. A second faculty
supports scoping demonstrations. Dates are relative to seeding in Asia/Colombo.
The historical expired example is explicitly seeded as synthetic past data;
production approval validation and database constraints remain enabled.

The demo review used actual student/admin browser logins, checked catalogue and
personal/queue contents, and verified elapsed-request controls. Screenshots in
`campuscore-t8b-live-1d1359x6/evidence`:

- `catalogue-desktop.png`
- `my-bookings-desktop.png`, `my-bookings-mobile.png`
- `approval-queue-desktop.png`, `approval-queue-mobile.png`
- `demo-review.json` records the four successful review checks.

The previous manual-QA database and all its data remain untouched. Only its app
processes were stopped to free 3108/8188. Automated regression services use their
own ports and databases. No T8A, existing Noticeboard, shared or production database
was used. All migrations, including V8, remain byte-identical to the checkpoint.

## Figma comparison

Rechecked the existing
[desktop module](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=399-1117),
[mobile catalogue](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=454-454)
and [mobile review cards](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=454-3042).
The heading now matches “Facility Booking”; concise review actions, rounded compact
cards, navy text, cyan accents and named requests align more closely with those
screens. Existing CampusCore outline icons are reused.

Remaining differences are intentional MVP scope: standalone navigation pending
T8A integration, a date input/accurate busy ranges rather than invented slot chips
or counts, and a native request modal rather than the full-page mobile form.
Batch/degree/attachment/attendee additions remain outside the approved contract.
The older representative-approval design contradicts confirmed RBAC: MAIN_REP and
SUB_REP still cannot manage facilities or review bookings. This is not a pixel-
identical implementation of the older screens, and no shell integration was done.

## Files changed in this phase

| File | Purpose |
| --- | --- |
| `backend/src/main/java/com/campuscore/backend/dto/BookingResponseDto.java` | Optional name projection for review only |
| `backend/src/main/java/com/campuscore/backend/service/BookingService.java` | Use that projection only after queue authorization/scoping |
| `backend/src/test/java/com/campuscore/backend/integration/FacilityBookingPostgresIntegrationTest.java` | Name privacy, faculty scope and response regression cases |
| `frontend/src/types/booking.ts` | Optional review display name |
| `frontend/src/lib/booking-contract.ts` | Validate display names and calculate elapsed pending requests |
| `frontend/src/lib/booking-feedback.ts` | Status-aware failure/retry guidance |
| `frontend/src/lib/booking-proxy.ts` | Safer validation/conflict copy and queue-only name projection |
| `frontend/src/services/bookingService.ts` | Status-specific error fallbacks |
| `frontend/src/components/bookings/BookingsWorkspace.tsx` | Heading, icons, compact catalogue and appropriate failure controls |
| `frontend/src/components/bookings/BookingList.tsx` | Compact grid, name, expiry timer and accessible short actions |
| `frontend/tests/booking.test.mjs` | Sixteen additional contract/privacy/feedback cases |
| `frontend/tests/booking-ui.test.mjs` | Five additional browser refinement cases |
| `frontend/tests/booking-live.integration.mjs` | Three additional actual-stack refinement checks |
| `backend/demo/facility-booking.json` | Independent fictional demonstration catalogue |
| `backend/demo/README.md` | Seeding workflow and isolation boundaries |
| `backend/scripts/seed_t8b_demo.py` | Opt-in empty-demo-only seeder and private credentials |
| `backend/scripts/test_seed_t8b_demo.py` | Five isolation guard tests |
| `backend/T8B_TESTING.md` | Link current results while retaining historical checkpoint |
| `frontend/BOOKINGS_UI.md` | Link current results while retaining historical checkpoint |
| `docs/T8B_FULLSTACK_VERIFICATION.md` | Link current results while retaining historical checkpoint |
| `docs/T8B_UI_REFINEMENT_VERIFICATION.md` | Manual QA, changes, results, Figma comparison and demo instructions |

## Reproduction and limits

Follow `backend/T8B_TESTING.md` and `frontend/BOOKINGS_UI.md` for regression commands;
use `verify_t8b_fullstack.py` to create new isolated test databases. For demonstration
seeding, see `backend/demo/README.md`; it requires an explicit demo-purpose state
and refuses existing data. The new tests extend the prior suites without changing
fixtures into presentation data.

There is no new RBAC, migration-number or functional blocker. Shared-shell work
remains deferred. Deployment still requires target `btree_gist` availability and
migration permissions. The unchanged Flyway warning about PostgreSQL 18 being
newer than its tested PostgreSQL 17 support remains; no dependency upgrade or
production-deployment claim is made.
