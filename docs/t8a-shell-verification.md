# T8A shared shell verification

T8A passes the local review checks after three shell fixes: **426 successful checks, zero failures and zero skips**. The verified changes are ready for teammate review through [PR #46](https://github.com/Ethernet-G19/CampusCore/pull/46). This report addresses [issue #39](https://github.com/Ethernet-G19/CampusCore/issues/39), using the 7–8 December 2026 verification session in Asia/Colombo. The owner authorized committing, pushing and finalizing the existing PR on 8 December; GitHub records its current publication and review status.

## Git and scope

- Verification baseline: `feature/ticket-8-desktop-shell`, HEAD `9baf59f` before the final fixes were committed.
- Remote feature branch: **0 ahead / 0 behind**. Relative to `origin/main` (`743c4ca`): **1 ahead / 0 behind**. No merge conflicts in the three-way `git merge-tree` inspection; no merge or rebase performed.
- Relevant unmerged teammate work: `origin/feature/36-batch-number` (`573122c`) adds the cohort field, academic UI changes and migration V6; `origin/ci/43-github-actions` (`86e08ad`, PR #44) adds CI. Its explicit frontend test list omits `workspace-shell.test.mjs`; coordinate adding it when CI integrates. Neither branch was integrated.
- Final fetch also discovered the three feature branches below. Read-only merge simulations against committed T8A HEAD found **no textual conflicts** with T6, T7 or T9; those simulations exclude the new uncommitted fixes/tests and do not establish runtime compatibility.

| Remote branch and tip | HEAD ahead / behind branch | Integration relevance |
| --- | --- | --- |
| `feature/ticket-6-polling-and-scoping` `0a1e6c6` | 1 / 18 | Changes Noticeboard feed/cards/composer, notice contracts/services, tab semantics, representative publishing and polls; includes V6 and V6.5. `NoticeBoardFeed.tsx` is modified by both features and needs semantic review to preserve the shared shell. Home must be rechecked against the extended contracts. |
| `feature/ticket-7-financial-ledger` `95ef96f` | 1 / 1 | Adds `/dashboard/ledger`, session-context fields, private receipt storage and V7. The new page can inherit the shell; enable its currently Planned navigation only during integration. |
| `feature/ticket-9-calendar-and-slot-matcher` `36d40c8` | 1 / 1 | Adds calendar/slot routes and V9; modifies the old academic Sidebar, login/session/auth helpers and middleware. Its committed middleware contains a temporary unconditional auth bypass for `/dashboard/calendar` and `/dashboard/slot-matcher`. **Remove/review this before integration**, then rerun unauthenticated and five-role checks. |

- The pre-existing rules edit, Java 17 → Java 25, is preserved unchanged. SHA-256: `6dd8b9248627f23bdcc965c6c48967b86c1f2dc585faca78131e6828f8362279`.
- No backend source, migrations, IAM middleware, academic module or package dependencies changed. No T8B worktree files, processes or databases were changed. The verification phase performed no Git publication or PR mutations; finalization is authorized separately. No merge or rebase is part of finalization.

## Final results

Counts below are the final result for each suite, not sums of repeated runs.

| Check | Passed | Failed or errors | Skipped |
| --- | ---: | ---: | ---: |
| Frontend auth, notice, context and workspace unit tests | 122 | 0 | 0 |
| Existing Noticeboard Chromium UI suite, HTTP fixtures | 25 | 0 | 0 |
| New T8A Chromium acceptance suite, real Next/Spring/PostgreSQL | 31 | 0 | 0 |
| Existing live Noticeboard acceptance runner, real services and local SMTP | 23 | 0 | 0 |
| Backend Java 25 `mvn clean verify`, PostgreSQL and IAM enabled | 225 | 0 | 0 |

The 31 T8A cases include one successful reproduction of the separately scoped academic integration defect; that case does not certify academic data loading. Backend totals include all 25 `NoticePostgresIntegrationTest` cases and all 4 `AuthWorkflowIntegrationTest` cases. TypeScript (`npx tsc --noEmit --incremental false`), lint, production build and `git diff --check` pass. The original repository Geist font files were used. The executable JAR manifest identifies Java 25, `JarLauncher` and `BackendApplication`.

Initial failures: the original shell passed 25/27 new browser cases and failed mobile navigation focus and the mobile-to-desktop drawer reset. Both pass after fixes. Visual inspection also identified a stretched access icon. The first backend attempt inside the sandbox reported 213 tests, 150 infrastructure errors and 17 skipped tests because Mockito attach and local sockets were unavailable; it was superseded by the successful, explicitly enabled Java 25 run outside the sandbox. No final failed, cancelled or skipped cases remain.

## Browser coverage

All five roles (`SYSTEM_ADMIN`, `FACULTY_ADMIN`, `MAIN_REP`, `SUB_REP`, `STUDENT`) pass Home and Noticeboard navigation, active links, verified session name/role, actual populated feeds and overflow checks at **1920×1080, 768×900, 320×900 and 375×900**. Additional desktop checks pass at 1024, 1280 and 1440px.

- Desktop sidebar measures 280px; header measures 92px and stays sticky. Home feed/glance widths measure approximately 65/35. Noticeboard uses its own composition within the full-width workspace main area.
- Mobile drawer: initial close-button focus, forward/backward Tab wrapping, Escape, explicit close, backdrop close, same-route focus restoration, destination main focus and breakpoint reset all pass. Skip link and keyboard link activation pass. Focus preserves scroll position so the destination heading stays below the sticky header.
- Admin navigation appears only for System Admin. The other four roles are redirected from `/admin/academic`. Unimplemented modules and Settings remain noninteractive and labeled Planned.
- Home: five newest persisted notices, real empty Campus Life category, category switching, correct ordering, long content wrapping, delayed loading, feed/profile error recovery and stale-response protection pass. Failures/delays are deliberately injected at the browser boundary; successful recovery uses real services.
- Login, HttpOnly/Secure/SameSite cookies, session-context identity, absence of browser-storage credentials, logout and post-logout route protection pass for all five roles. The live Noticeboard runner also verifies real expiration/refresh rotation and rejected refresh replay.
- Noticeboard: real General/faculty publication, PostgreSQL persistence, role restrictions, faculty isolation, categories, ordering, spoofed-author rejection and CSRF protections pass. Existing composer validation, drafts, duplicate-submission protection, loading/errors and responsive layout pass in the 25-case UI suite.

## Figma comparison

Reviewed the established [desktop Home 399:3](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=399-3) and [mobile Home 454:3](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=454-3), plus the final five-role desktop/mobile page structure. Inspected rendered Chromium screenshots at all four primary widths, including loading/error states.

The shell follows the desktop sidebar/header dimensions, local icon vocabulary, teal active states, card styling and wide Home composition. This is a responsive web adaptation: mobile uses a drawer and stacked content rather than the native-style bottom navigation and swipeable highlights in Figma. Glance content uses real role/faculty information and working links; schedules, polls, search and notifications remain deferred. The glance column scrolls with content. Pixel-exact parity with those richer reference screens is not claimed.

## Confirmed changes

| File | Change |
| --- | --- |
| `frontend/src/components/workspace/WorkspaceShell.tsx` | Restore focus after mobile route/current-route selection; reset drawer state/focus at the desktop breakpoint; preserve scroll during focus; constrain the access shield to 20×20px. |
| `frontend/tests/workspace-live.integration.mjs` | Add 31 opt-in, real-service Chromium acceptance cases with isolated DB creation, ephemeral service ports, redacted diagnostics and screenshots. |
| `frontend/tests/notice-live.integration.mjs` | Allow a separate PostgreSQL port and update the admin-link selector to the shell's current accessible name. |
| `docs/t8a-shell-verification.md` | Record evidence, limitations and reproduction. |
| `docs/t8a-pr-description-proposed.md` | Record the description prepared for the existing PR 46. |

## Separate academic finding and review handoff

The pre-existing academic client requests `http://localhost:8080/api/v1/faculties`, `/degrees` and `/batches` directly without an Authorization header. Browser observation captured and aborted these calls without contacting port 8080. The page displays its data-load error. Against the isolated real Spring instance, an unauthenticated faculty request returns **401**, while the same endpoint with the real System Admin bearer token returns **200** and the seeded faculties. The default URL and missing authenticated proxy path are confirmed; a specific CORS diagnosis is not claimed. Academic navigation works, but academic data loading remains a separate owner-coordinated issue. No academic source was changed.

No T8A verification blocker remains locally. Finalization includes only the verified fixes, tests and documentation; the unrelated rules edit stays unstaged. Teammate review remains required before merge. Coordinate shared navigation when integrating T8B and coordinate migration sequencing with the owners. The T9 auth bypass is an integration blocker on that separate branch, not a T8A regression; T8A introduces no migration.

The T9 bypass is in `frontend/src/middleware.ts`, lines **6–12**, introduced by commit **`36d40c820f699a2046629c6145c11cf873a311c7`** (`feat(ticket-9): add academic calendar and batch slot matcher`). The path comparisons on lines 8–9 return `NextResponse.next()` on line 11 before cookie reading and JWT verification on lines 14–15. Requests for `/dashboard/calendar` and `/dashboard/slot-matcher` therefore bypass the frontend session check and login/refresh redirects. This finding concerns the frontend page guard; it does not establish a bypass of backend endpoint authorization. [Exact T9 source](https://github.com/Ethernet-G19/CampusCore/blob/36d40c820f699a2046629c6145c11cf873a311c7/frontend/src/middleware.ts#L6-L15).

## Reproduction and retained evidence

Tools used: Node 24.22.0, Next 14.2.35, Spring Boot 3.5.5, Temurin 25.0.4, PostgreSQL 18.6 and installed Chromium through Playwright Core. A new PostgreSQL cluster was initialized under `/private/tmp/campuscore-t8a-verification/pgdata`, listening only on loopback port **55439**, with a dedicated local test role. No existing cluster/database was used. All services started by the runners were stopped; the dedicated cluster is stopped after verification and its test data retained.

Final T8A DB: `campuscore_t8a_f66a6179_test` (Spring 57103; Next 57104). Separate databases: `campuscore_t8a_backend_test` and `campuscore_noticeboard_live_t8afinal_test`. Diagnostic logs and screenshots are under `/private/tmp/campuscore-t8a-verification`; raw credentials are not included in the report or repository.

With a dedicated test cluster running, production build and executable JAR prepared, run from `frontend`:

```sh
node --test tests/auth.test.mjs tests/notice.test.mjs tests/notice-context.test.mjs tests/workspace-shell.test.mjs
npm run lint
npx tsc --noEmit --incremental false
npm run build
PLAYWRIGHT_MODULE='<installed playwright-core>' \
PLAYWRIGHT_EXECUTABLE_PATH='<installed Chromium executable>' \
node --test tests/notice-ui.test.mjs
T8A_LIVE_TESTS=true T8A_PG_PORT=55439 T8A_PG_USER=t8a_review \
PLAYWRIGHT_MODULE='<installed playwright-core>' \
PLAYWRIGHT_EXECUTABLE_PATH='<installed Chromium executable>' \
node --test tests/workspace-live.integration.mjs
NOTICEBOARD_LIVE_TESTS=true NOTICEBOARD_PG_PORT=55439 NOTICEBOARD_PG_USER=t8a_review \
NOTICEBOARD_LIVE_DB=campuscore_noticeboard_live_newunused_test \
PLAYWRIGHT_MODULE='<installed playwright-core>' \
PLAYWRIGHT_EXECUTABLE_PATH='<installed Chromium executable>' \
node tests/notice-live.integration.mjs
```

Use a new lowercase database suffix on each Noticeboard live run. Set `JAVA_HOME` to Java 25 for Maven. Enable `NOTICEBOARD_POSTGRES_TESTS`/`IAM_INTEGRATION_TESTS` and supply their explicit local test JDBC URLs/users/password settings for the 225-case backend run. The dedicated cluster uses local trust authentication and an explicitly empty test password; no application credentials are required.
