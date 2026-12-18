# T8A–T8B master integration verification — December 16, 2026

Historical baseline: 833 checks passed on December 16. See the [Main Rep review
verification](T8B_MAIN_REP_VERIFICATION.md) for the subsequent permission change and its independent results.


## Outcome and Git boundary

Facility Booking now uses the merged T8A WorkspaceShell. Real browser, Spring Boot,
PostgreSQL, authentication, authorization and concurrency regressions pass. The
application changes described here remain **uncommitted and unstaged** for review.
No push, PR, rebase, force-push or merge into main was performed.

The actual target was `/Users/senansenujaya/Desktop/CampusCore-T8B`, branch
`feature/ticket-8-facility-booking`, initially clean at
`026c6095170d6fa650b2faf43ca40b966ea05255`. Fetch verified main still at the audited
`34848a01e05498272041ed9a7b853ca18a88b9c6`. Its normal, conflict-free local merge is
`5c8cb5522c0d2c60c1a1336b53a67af665457242`, with those two commits as parents.
The original T8B history is preserved. The separate CampusCore/T8A worktree and its
pre-existing development-rule edit were preserved.

Implementation and executable verification used a private temporary copy of that
merge, with a SHA-256 checkpoint of all 260 tracked files. A guarded allowlist copy
installs only the files listed below into T8B, checking the original hashes first.
No generated build output, node_modules, environment file, private account file,
credential, database, screenshot or runtime log is included in the Git changes.

## Integrated UI and authentication

- Facility Booking is an active shared-sidebar destination for all five roles.
  DashboardHome has a booking quick-access link using the existing design tokens.
- Removed the module's second header, logo, navigation, logout control, skip link
  and main landmark. There is one shell header, one main, and one shell logout.
- The catalogue/availability split begins at 1280px, leaving useful card width
  beside the 280px sidebar. Availability sticks at 116px below the 92px header.
  Smaller widths stack the panels within the existing shell padding.
- The existing modal, own bookings, cancellation, named administrator queue,
  expired-pending warnings, rejection, descriptive button labels, focus behavior
  and server-provided authorization remain intact.
- Booking and Noticeboard services now use a single browser-runtime refresh
  coordinator. Workspace identity already uses Noticeboard's service, so it shares
  the same coordinator. Generation guards avoid a second renewal for late 401s;
  requests retry at most once. 403/409 and uncertain network mutations are not
  automatically retried. The global state contains only a promise and a counter.
- T6's `send`/`refreshOnce` interface was inspected and retained, with the additional
  generation-aware `requestWithRefresh` interface. No unfinished T6 code/history
  was merged or cherry-picked. JWTs remain solely in HttpOnly cookies.

**Verified refresh defect and fix:** a production-browser expiry test reproduced
successful POST renewal being invalidated by a competing Next.js background
prefetch redirect through GET `/auth/refresh`. Next 14 strips Flight headers before
middleware, then restores them for route handlers. Both middleware and the refresh
route therefore reject unauthenticated prefetch with 401/no-store and no cookie
mutation, without consuming the rotating refresh token or serving protected
content. Active navigation retains its existing refresh behavior and role checks.
The real test now observes four initial protected 401s, one POST renewal, successful
retries, restored availability/profile, subsequent Noticeboard navigation and intact
rotated HttpOnly cookies. Network scheduling gates use `route.continue`; none of
these responses comes from an HTTP fixture.

## Final results

| Suite/check | Passed | Failed/errors | Skipped |
| --- | ---: | ---: | ---: |
| Full backend Maven package suite | 398 | 0 | 0 |
| Included: booking PostgreSQL cases | 71 | 0 | 0 |
| Included: IAM PostgreSQL workflows | 4 | 0 | 0 |
| Included: Noticeboard PostgreSQL cases | 25 | 0 | 0 |
| Frontend unit suites | 239 | 0 | 0 |
| Production Chromium booking/Noticeboard fixture UI suites | 54 | 0 | 0 |
| Real booking full-stack acceptance checks | 79 | 0 | 0 |
| Real inherited T8A workspace checks | 31 | 0 | 0 |
| Real inherited Noticeboard checks | 23 | 0 | 0 |
| Demonstration seeder isolation unit tests | 5 | 0 | 0 |
| Separate integrated demonstration browser smoke checks | 4 | 0 | 0 |

The 71/4/25 rows are subsets of 398, not additional cases. IAM's four workflows ran
with both production Next.js and actual Chromium enabled, including browser
registration, login, refresh and logout. The formerly skipped database descriptors
are fully enabled: parameterization expands the old 17 descriptors into 29 IAM and
Noticeboard cases. No final database suites were skipped. Repeated diagnostic runs
are not added to these totals.

TypeScript `tsc --noEmit`, ESLint, Next.js production build and executable Spring
Boot JAR packaging passed. The new refresh coordinator has 11 focused tests;
10 added authentication checks cover prefetch guards and preserved authorization.
Existing test clients reset shared state between independent browser scenarios.

Real acceptance covers seven synthetic users, every approved role, two faculties,
facility creation/editing by authorized administrators, catalogue/date availability,
request submission, owner cancellation, administrator approval/rejection, forbidden
representative/student management/review, cross-faculty restrictions, requester-name
privacy, expired approval bypass rejection, permitted expired rejection, status
reload persistence and real SMTP invitation activation. Simultaneous approvals
produce one success and one safe 409; adjacent intervals both persist. PostgreSQL
also exercises concurrent transactions and the partial exclusion constraint.

Every role was checked at **320, 375, 768, 1024, 1280, 1440 and 1920px** (35 checks),
including active navigation, single landmarks, no horizontal overflow, useful card
widths, panel stacking, header/sidebar geometry, mobile Escape/focus restoration,
Home quick access and request-modal bounds. These are Chromium viewport checks;
physical-device and other browser-engine certification are not claimed.

The user-reported manual QA remains recorded in the December 7 report: student
login/browsing/submission/My Bookings; faculty-admin login/review; expired validation;
and successful approval. This integrated run additionally verifies the shared shell
and current real stack. It does not represent new user sign-off.

## Failures investigated during verification

All final reruns pass. Initial diagnostics exposed the competing refresh/prefetch
cookie mutation described above. The refresh helper was also made shared across
separately loaded browser chunks. Inherited runners required test-only corrections:
explicit generated PostgreSQL password support, Noticeboard's Flyway target 5 → 8
for the already-present booking entities, waiting for rendered filter results, and
waiting for restored cookies after navigation renewal. No application migration or
backend authorization was relaxed to make tests pass.

The existing separately scoped Academic Administration API authentication finding
remains reproducible in the workspace suite. Its diagnostic requests are isolated
in tests. That API's production source and behavior were not changed in this task.

## Figma comparison

Read-only comparison used the existing CampusCore master Figma file
`KAJi2GR0s7Ou4fFKbGohpb`, original desktop workspace node `399:3` and its Facility
Booking destination `399:911` (navigation node `399:41`). The 280px sidebar, 92px
header, original local SVG icon set, pale workspace surfaces, teal active state,
typography assets, rounded controls and shared navigation hierarchy are retained.
All local shell SVG files are nonempty and byte-identical to merged main. Final
desktop, mobile queue and open-drawer screenshots were inspected visually.

This retains the accepted T8A responsive-web adaptation. The mobile drawer is not
a new reproduction of a separate native bottom-navigation mockup. Rich Home mock
poll/schedule widgets, future global search/notifications and unrelated destinations
remain planned features. No unrelated Figma redesign or pixel-exact claim is made.

## Database isolation and future migration dependencies

All test and review databases were newly created in dedicated T8B PostgreSQL
clusters. Existing T8A, Noticeboard, demonstration, development, teammate and shared
clusters were not modified. No Flyway clean, repair, out-of-order setting, baseline
change, renumbering or applied migration edit was used. **V1–V5 and V8 remain
byte-identical**, as do all backend application/security files.

Local PostgreSQL 18.6 successfully installs `btree_gist` as a non-superuser database
owner; an unprivileged negative check rejects installation. Target deployment must
have the extension package available and permit the migration identity to install
it (or have a DBA provision it appropriately), plus permission to create the V8
objects/constraint. Verify those privileges on each deployment target first.
Flyway emits: PostgreSQL 18.6 is newer than its tested support, latest supported
PostgreSQL version 17. This warning is recorded; no unrelated dependency upgrade
was made.

Future coordinator decisions, **not integrated here**:

| Branch | Observed migration / compatibility requirement |
| --- | --- |
| T6 `95b7cd4…` | Stacks on batch PR #45: V6 batch number and V6.5 polling/notice scoping. SQL header still says V7; filename controls the version. Combined-history assertions must include V8. Reconcile the future refresh-client add/add and Noticeboard changes using generation-aware requests. |
| T7 `693ecb7…` | V7 ledger is additive. Its PostgreSQL test target 7 must include the approved complete inventory before loading V8 entities. Its documented sequence must include V8. Additive current-session batch fields remain compatible with the current allowlist parser. |
| T10 `7778993…` | Competing V6 pending-invitation migration collides with T6's V6. Janitha must resolve number/history ownership before integration. |

A database already migrated through V8 cannot simply receive new lower-numbered
V6/V6.5/V7 files under default Flyway validation. The coordinator must approve a
safe deployment sequence/history strategy; use fresh disposable databases to test
the combined inventory. Do not solve this through out-of-order, repair, clean or
editing applied files. These dependencies block future teammate integration, not
the verified current V1–V5/V8 app.

## Every created or modified repository file

Paths below are relative to CampusCore-T8B, and describe changes after the authorized
merge. The merge itself contains the previously reviewed T8A commit history.

| File | Reason |
| --- | --- |
| `frontend/src/components/workspace/WorkspaceShell.tsx` | Activate existing Facility Booking sidebar entry for all roles. |
| `frontend/src/components/workspace/DashboardHome.tsx` | Add booking quick access and update outdated upcoming-bookings copy. |
| `frontend/src/components/bookings/BookingsWorkspace.tsx` | Remove duplicate shell/landmarks; adapt split/sticky geometry. |
| `frontend/src/services/refresh-client.ts` **new** | Shared, generation-guarded, bounded authentication renewal. |
| `frontend/src/services/bookingService.ts` | Use the shared coordinator; retain contracts/errors. |
| `frontend/src/services/noticeService.ts` | Share renewal with workspace and bookings. |
| `frontend/src/middleware.ts` | Prevent unauthenticated prefetch from renewing/clearing sessions. |
| `frontend/src/app/auth/refresh/route.ts` | Guard redirected prefetch after Next restores Flight headers. |
| `frontend/tests/refresh-shared.test.mjs` **new** | Cross-service/chunk refresh concurrency and bounded error tests. |
| `frontend/tests/auth.test.mjs` | Prefetch cookie preservation and protected-role tests. |
| `frontend/tests/booking.test.mjs` | Reset shared runtime between independent test scenarios. |
| `frontend/tests/notice.test.mjs` | Reset shared runtime between independent test scenarios. |
| `frontend/tests/notice-context.test.mjs` | Reset shared runtime between independent test scenarios. |
| `frontend/tests/booking-ui.test.mjs` | Supply existing shell's System Admin faculty fixture. |
| `frontend/tests/booking-live.integration.mjs` | Five-role/seven-width shell matrix and actual refresh-race regression. |
| `frontend/tests/workspace-live.integration.mjs` | Isolated password support, V8 history/navigation expectations, deterministic waits; preserve Academic diagnostic. |
| `frontend/tests/notice-live.integration.mjs` | Isolated password support/redaction and complete existing migration target. |
| `frontend/tests/live-auth.integration.mjs` | Wait for real renewal cookies; keep Academic API separately scoped. |
| `backend/T8B_TESTING.md` | Link current integrated results while retaining historical checks. |
| `frontend/BOOKINGS_UI.md` | Link current shared-shell implementation/results. |
| `docs/T8B_FULLSTACK_VERIFICATION.md` | Mark earlier results/environment as historical; link current run. |
| `docs/T8B_UI_REFINEMENT_VERIFICATION.md` | Preserve manual QA history and link current integration. |
| `docs/T8B_MASTER_INTEGRATION_VERIFICATION.md` **new** | This complete integration, evidence and dependency report. |

## Reproduction and retained evidence

Final raw evidence is private and excluded from Git:

- `/private/tmp/campuscore-t8b-live-dbfebuvl/evidence/fullstack-bd23204d.json`
  contains 79 PASS results and real method/path/status exchanges, `mockedBackend:false`.
- The same evidence directory has `master-{role}-{width}.png` for the 35 combinations.
- `workspace-evidence/`, `workspace-live.log`, `notice-live.log`, and
  `regressions-d3af5fef.log` reside under that disposable runtime.
- `/private/tmp/t8b-integration-{units,browser,build}.log` contains frontend results.
- Final demonstration screenshots and smoke JSON are in the persistent review
  environment below. No screenshot embeds credentials.

Run frontend units from `frontend` with
`node --test tests/*.test.mjs` (browser fixture suites require their existing
Playwright setup); run `node node_modules/typescript/bin/tsc --noEmit`, `npm run lint`
and `npm run build`. The committed `backend/scripts/verify_t8b_fullstack.py`
`prepare` action always creates a fresh isolated cluster; use its `regressions`,
`build`, `start` and `browser` actions with the resulting private state path. Never
point those actions at an existing shared database. This run additionally enabled
`IAM_NEXT_INTEGRATION=true` and `IAM_BROWSER_TESTS=true`, and supplied existing local
Playwright module/executable paths. Private orchestration passes generated secrets
via environment only; they are not copied into this report.

## Running local manual-review application

**URL:** http://localhost:3118/dashboard/bookings (login redirects when needed).
Use **localhost**, and a separate browser profile or private window: cookies are
host-scoped, so unrelated apps on other localhost ports can share their cookie names.

Persistent private root:
`/Users/senansenujaya/Library/Application Support/CampusCore/T8B-demo-integrated-20261216-65a04da8`

Private accounts: `campuscore-t8b-live-4u38czsi/demo-logins.txt` beneath that root.
It and the JSON/state are mode 0600, with private parent permissions. Open the file
locally; do not paste its passwords into Git or chat. It lists all five roles plus
second-faculty accounts. Start with `student@campuscore.demo.test`, then use
`faculty.admin@campuscore.demo.test` for Computing review. Synthetic names only.

The separate demonstration DB has seven users, two faculties, six facilities and
eight realistic bookings; automated mutations never target it. Its Spring backend
is on loopback 8198, with a separate new PostgreSQL cluster. Frontend and backend use
the same generated signing key, supplied privately. The private copied checkout
contains the verified integration source and production build. `LOCAL_REVIEW.txt`
at the private root documents safe restart/stop commands and exact state path.

Screenshots under `campuscore-t8b-live-4u38czsi/evidence/`:
`integrated-catalogue-desktop.png`, `integrated-my-bookings-desktop.png`,
`integrated-my-bookings-mobile.png`, `integrated-request-mobile.png`,
`integrated-approval-desktop.png`, `integrated-approval-mobile.png`, and
`integrated-mobile-navigation.png`. Four final real-stack demonstration smoke checks
pass without modifying its bookings. Services remain running for manual QA.

No current T8B functional blocker was found. Future migration coordination,
separately scoped Academic API work and user review remain outstanding. No further
commit, push or integration is authorized until the user reviews this result.
