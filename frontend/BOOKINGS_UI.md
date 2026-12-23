# Facility booking UI and verification

Current booking review permissions and reproduction steps are in the [Main Rep verification record](../docs/T8B_MAIN_REP_VERIFICATION.md).

**Historical baseline: [T8A–T8B master integration — December 16, 2026](../docs/T8B_MASTER_INTEGRATION_VERIFICATION.md).**
398 backend, 239 frontend unit, 54 fixture UI, 79 real booking full-stack,
31 workspace and 23 Noticeboard checks passed with zero failures/skips.
The shared shell is now integrated; earlier implementation/environment statements
below are historical. Use the current report for the running review URL.

[Latest UI refinements and user-reported manual QA — December 7, 2026](../docs/T8B_UI_REFINEMENT_VERIFICATION.md)
records 398 backend, 215 frontend unit, 54 browser and 43 real full-stack passes,
with no skips, plus separate demonstration data. Earlier results below are historical.

The December 2, 2026 [real full-stack verification report](../docs/T8B_FULLSTACK_VERIFICATION.md)
adds an actual browser → production Next.js → Spring Boot → PostgreSQL run:
40 checks passed without HTTP fixtures. The December 1 results below remain a
historical checkpoint. Current backend verification has zero skipped cases.

Facility Booking uses the shared dashboard shell. System Admins, Faculty Admins and
faculty-assigned Main Reps see the approval queue tab. Spring validates the live
academic assignment before returning any rows. Main Reps see other requesters’
names only in the authorized queue and find their own requests in My bookings.
An empty queue explains that distinction. Sub Reps and Students see Facilities
and My bookings.

## Backend review and verified correction

The review covered the uncommitted T8B services, controllers, DTOs, entities,
repositories, security configuration, exception handling, migration and isolated
database test runner. No critical defect was identified in the reviewed paths.

| Finding | Evidence and correction |
| --- | --- |
| P2 Unsupported booking media type returned 500 | A new MockMvc regression reproduced text/plain returning 500 through the global exception handler. BookingExceptionHandler now returns a fixed 415 response, scoped to the booking/facility controllers. IAM and unrelated error handling are unchanged. |

The transaction review confirmed that public BookingService writes run within a
transaction, including approve/reject calls into the private review method.
Facility locking precedes booking locking. The initial booking lookup returns a
scalar facility ID, so it does not cache an old booking before locks are acquired.
The overlap recheck and write occur while the facility lock is held; the partial
PostgreSQL exclusion constraint independently protects alternative write paths.

Service authorization reloads the active account, checks separate management and review permissions, scopes facilities by the current faculty, and checks the
requester before cancellation. Requester, reviewer and workflow status cannot be
selected by request DTO fields. The named exclusion failure remains a fixed 409;
unrelated integrity failures remain distinct and do not disclose SQL to the client.

Existing migration files in this worktree are byte-for-byte unchanged from
the accepted checkpoint (the actual inventory is V1–V5 and V8). Latest remote
main still contains V1–V5; no V8 collision was found. This phase adds no migration
and migrates only new disposable databases during backend regression tests.

## Proxy and session boundaries

The new `/api/facilities` and `/api/bookings` routes use fixed backend paths,
validated UUIDs, dates, time zones and bodies. The catch-all route files accept
only documented path shapes and booking actions. Browser-controlled URLs,
requester IDs and role/status fields cannot choose an upstream endpoint or expand
the request DTO. Facility management POST/PATCH proxies are included; management
forms are outside this UI phase.

Mutation requests require an exact matching Origin and reject contradictory
cross-site Fetch Metadata. Forwarded-host headers do not establish the destination
origin. The server verifies the HttpOnly access cookie and forwards only its Bearer
token to Spring; incoming browser Authorization/Cookie headers are not relayed.
Responses use allowlisted DTO projections and no-store headers, strip upstream
cookies and credentials, sanitize errors, reject redirects and enforce a timeout.

The client uses only same-origin API calls. A 401 renews the existing HttpOnly
session through `/api/auth/refresh` and retries once. Concurrent calls share renewal;
a late 401 reuses a completed renewal instead of rotating again. A 403 or 409 is
not refreshed or automatically retried. Network failures of mutations are not
retried because their outcome may be uncertain. No JWT is read from JavaScript,
placed in browser storage, or returned by a booking endpoint.

The approval queue uses the live `/api/v1/session` response, not a JWT role claim.
Only SYSTEM_ADMIN and assigned FACULTY_ADMIN accounts receive its UI controls.
Spring remains the authority for every management, request, review and cancellation
operation, regardless of what the browser displays.

## UI behavior

Facility and booking data come from the API. Loading, empty and error states are
distinct and errors have retries. A conflict retains the request draft and refreshes
availability. Successful mutations reload server data rather than assuming a final
status locally. Request and action controls prevent duplicate submissions.

Availability uses the browser time zone, which is displayed beside the date.
Local datetime inputs convert to absolute ISO instants. Nonexistent local times,
invalid ranges and blank purposes are rejected before submission; Spring rechecks
all constraints. PostgreSQL microseconds are preserved when validating response
intervals. Obsolete availability responses cannot replace a newer date selection.

Cancellation has an explicit confirmation. The dialog uses a native modal with
explicit field labels, keyboard focus containment, Escape handling and return of
focus to its trigger. Pending submissions disable form editing and closure.

## Reproduce verification

From `frontend`, use the existing lockfile and dependencies:

```sh
npm ci
node --test tests/auth.test.mjs tests/notice.test.mjs tests/notice-context.test.mjs tests/booking.test.mjs
npx tsc --noEmit
npm run lint
npm run build
```

After the production build, run Chromium tests using an installed Playwright Core
module and compatible Chromium executable. Both paths are optional if the module
and browser are already discoverable by Playwright:

```sh
PLAYWRIGHT_MODULE="/absolute/path/to/playwright-core" \
PLAYWRIGHT_EXECUTABLE_PATH="/absolute/path/to/chromium" \
node --test tests/booking-ui.test.mjs tests/notice-ui.test.mjs
```

The browser suite starts temporary local fixture and production Next servers,
uses random test signing keys and isolated browser contexts, and stops them after
the run. It does not contact any database or a running application instance.
Playwright was installed only in the temporary verification directory; no product
dependency or lockfile was changed. Screenshots cover 320, 375, 768 and 1440 px.

Backend regression command, from `backend`:

```sh
python3 scripts/verify_t8b_postgres.py --pg-bin /path/to/postgresql/bin
```

That runner always creates a new private PostgreSQL cluster and UUID-named T8B
database, disables the existing IAM/noticeboard database suites, and stops its
cluster afterward. No existing T8A, noticeboard, development or shared database
was used. No Flyway clean or repair was run.

## Results on December 1 2026

| Verification | Passed | Failed | Skipped |
| --- | --- | --- | --- |
| Frontend auth, noticeboard, context and booking unit tests | 199 | 0 | 0 |
| Of those, new booking proxy, contract and service unit tests | 80 | 0 | 0 |
| Production Chromium booking and Noticeboard regression tests | 49 | 0 | 0 |
| Of those, new booking Chromium tests | 24 | 0 | 0 |
| Backend suite, including real PostgreSQL T8B tests | 367 | 0 | 17 |
| Of those, T8B PostgreSQL cases | 69 | 0 | 0 |

TypeScript, ESLint, Next.js production build, backend compilation and Spring Boot
executable-JAR packaging passed. The 17 skips are four existing IAM and thirteen
existing noticeboard database cases. There are no skipped T8B PostgreSQL cases.

Browser tests use a controlled Spring HTTP fixture; they are not a combined live
browser → Next → Spring → PostgreSQL run. Real Spring/JWT/faculty/ownership and
concurrency behavior is covered independently by the 69 PostgreSQL cases. Target
deployment still needs its existing btree_gist/migration privileges checked;
the existing Flyway PostgreSQL 18 compatibility warning remains documented in
the backend testing notes. No production database compatibility claim is made.

There is no outstanding team decision for the standalone page and proxies.
Integration into the shared shell remains deferred until T8A is merged and that
integration is requested. No commit, push or merge was performed.

## Files changed in this phase

| File | Purpose |
| --- | --- |
| src/types/booking.ts | Facility, booking, availability and session types |
| src/lib/booking-contract.ts | Validated projections, role affordances and local-time conversion |
| src/lib/booking-proxy.ts | Fixed upstream routing, cookie authentication, CSRF checks and safe responses |
| src/services/bookingService.ts | Same-origin domain requests and bounded refresh/retry handling |
| src/app/api/facilities/route.ts | Facility catalogue and creation proxies |
| src/app/api/facilities/[...path]/route.ts | Facility update and availability proxies |
| src/app/api/bookings/route.ts | Booking request proxy |
| src/app/api/bookings/[...path]/route.ts | Session, own bookings, queue and validated action proxies |
| src/app/dashboard/bookings/page.tsx | Protected bookings route and metadata |
| src/components/bookings/BookingsWorkspace.tsx | Responsive catalogue, day availability and workspace state |
| src/components/bookings/BookingRequestModal.tsx | Accessible request dialog with draft/error handling |
| src/components/bookings/BookingList.tsx | Owned cancellation and administrator review controls |
| tests/booking.test.mjs | Proxy, response, validation, CSRF, time and refresh tests |
| tests/booking-ui.test.mjs | Production Chromium workflow, role, accessibility and responsive tests |
| ../backend/src/main/java/com/campuscore/backend/exception/BookingExceptionHandler.java | Scoped 415 correction |
| ../backend/src/test/java/com/campuscore/backend/exception/BookingExceptionHandlerTest.java | Regression reproducing and verifying the 415 correction |
| ../backend/T8B_TESTING.md | Link the earlier backend checkpoint to this phase's current results |
| BOOKINGS_UI.md | Review findings, contract, commands, exact results and limits |
