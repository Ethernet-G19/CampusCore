# T8B final integration verification

**READY FOR INTEGRATION COMMIT** as of December 23, 2026. The local merge is resolved and pending review on `feature/ticket-8-facility-booking` in `CampusCore-T8B`.

- Feature HEAD and fetched feature tip: `90d2bba664738f3f474b90203e1431eeed4a9a29`.
- Verified `origin/main` and pending `MERGE_HEAD`: `24beac43cd7bf8d62a0e14e21eb025c78dec2dd8`.
- The preflight verified the clean feature worktree, repository rules and earlier verification reports, and that main contains PRs #44, #45, #46, #48 and #49. The merge used `git merge --no-commit --no-ff origin/main`.
- The **845 passes** in `T8B_MAIN_REP_VERIFICATION.md` describe the historical standalone baseline. The results below are for the combined tree.

## Conflict resolutions and defects corrected

| Conflict path | Resolution |
| --- | --- |
| `backend/src/main/java/com/campuscore/backend/config/SecurityConfig.java` | Keep method-specific Booking and Facility role matchers, explicit denial of unlisted booking routes, and T6 Noticeboard publishing and moderation matchers. Ledger retains its scoped service authorization. |
| `backend/src/test/java/com/campuscore/backend/integration/NoticePostgresIntegrationTest.java` | Run the full Spring context through V8 and check exact successful Flyway history. Keep T6 audience shape and legacy constraint assertions. |
| `frontend/src/app/auth/refresh/route.ts` | Keep one dynamic route declaration and retain T8B’s uncached prefetch redirect and existing cookie handling. |
| `frontend/src/services/noticeService.ts` | Keep live degree options, publishing, polling payloads and deletion with a single import of the shared coordinator. |
| `frontend/src/services/refresh-client.ts` | Use the shared generation-aware coordinator with T7’s optional transport and abort guard. Retain one replay after a 401, late-401 handling and generation-guarded clearing of failed renewal. |
| `frontend/tests/auth.test.mjs` | Keep the expanded shared auth assertions including active versus prefetch refresh route behavior. The booking live runner exercises the real booking route. |
| `frontend/tests/notice-live.integration.mjs` | Retain real publication, audience, moderation and polling coverage and cross-platform database support. Assert full V8 history and preserve schema constraint assertions. |
| `frontend/tests/refresh-shared.test.mjs` | Keep the Noticeboard, Polling and Ledger shared-client cases. Preserve the T8B shared refresh cases in `booking-refresh-shared.test.mjs`. |
| `frontend/tests/workspace-live.integration.mjs` | Keep Ledger navigation and receipt tests, retain the T8B port guard, and update full history and placeholder expectations for the integrated shell. Scope receipt storage to the live runner’s artifact directory. |

Two conflicts also exposed duplicate declarations during the first production build. The final build succeeds with one refresh route declaration and one Noticeboard coordinator import. The first Maven run reported 79 booking context errors because Spring could discover the Ledger multipart test configuration. The booking integration test now explicitly selects `BackendApplication`. The booking browser smoke test initially looked for a FACULTY notice on the default tab. It now opens Campus Life according to T6’s audience mapping. Initial auxiliary live runs started while the combined JAR was still being packaged and were repeated with the final packaged application. The final runs below supersede those attempts.

## Behavior verified

| Role | Facility management | Booking queue and review | Catalogue and requests | Cancellation |
| --- | --- | --- | --- | --- |
| SYSTEM_ADMIN | Global | Global | Global | Own eligible requests |
| FACULTY_ADMIN | Own faculty | Own faculty | Own faculty | Own eligible requests |
| MAIN_REP | Denied | Other requesters, across degrees and batches in own faculty | Own faculty | Own eligible requests |
| SUB_REP | Denied | Denied | Authorized faculty | Own eligible requests |
| STUDENT | Denied | Denied | Authorized faculty | Own eligible requests |

Booking verification covered missing and inconsistent academic assignments, self-owned request filtering, direct self-review denial with unchanged audit fields, cross-faculty lookup and actions, requester display-name privacy, expired pending rejection, submission and reload, and cancellation ownership. PostgreSQL and live HTTP tests covered concurrent Main Rep and administrator overlapping approvals with one approval and one safe 409. Adjacent reservations both persisted. V8 still independently rejects overlapping APPROVED rows.

Noticeboard regression covered four audiences, degree and batch options, authorization of representative moderation, Campus Life and Academics tab routing, publication, embedded polls, votes, results, closure, faculty/batch isolation and reload persistence. The poll PostgreSQL concurrency suite covered closure racing with voting. The combined browser race verified exactly one successful duplicate ballot submission and one 409, with one vote in the persisted results.

Ledger regression covered scope isolation, append-only entries, decimal totals, summary consistency, duplicate reversals, receipt upload and download authorization, missing-receipt 404, receipt bytes and student privacy. The browser race verified one reversal and one 409, with the original net amount restored. System Admin has no Ledger navigation. Faculty Admin, Main Rep, Sub Rep and Student retain the Ledger link. All five roles have the Booking link and were exercised at 320, 375, 768, 1024, 1280, 1440 and 1920 px. The shared header and main landmark, mobile drawer controls, focus behavior and existing styling were retained.

The live four-service refresh test ran the actual Noticeboard, Polling, Ledger and Booking clients in one Chromium page. Four different real Next.js routes returned 401 after removal of the access cookie. One real renewal recovered all four. The separate workspace and Booking expiry check also recovered together with one refresh. The fixture tests cover late 401s, generation guards, bounded retry, cancellation signals, 403 without refresh and prefetch isolation. The IAM workflow and browser runs cover HttpOnly cookies, token rotation, invitation onboarding and logout.

## Migration and deployment evidence

| Version | SQL file | Origin |
| --- | --- | --- |
| V1 | `V1__create_academic_schema.sql` | Existing |
| V2 | `V2__create_iam_tables.sql` | Existing |
| V3 | `V3__harden_iam_security.sql` | Existing |
| V4 | `V4__rename_iam_token_columns.sql` | Existing |
| V5 | `V5__create_notices_table.sql` | Existing |
| V6 | `V6__add_batch_number_to_batches.sql` | Verified main |
| V6.5 | `V6.5__add_polling_and_notice_scoping.sql` | Verified main |
| V7 | `V7__create_ledger_entries.sql` | Verified main |
| V8 | `V8__create_facilities_and_bookings.sql` | Verified T8B |

Every SQL blob matches its source commit byte-for-byte. A fresh isolated PostgreSQL 18.6 database migrated through V8 and Spring started with Hibernate `ddl-auto=validate`. Exact successful history is `1,2,3,4,5,6,6.5,7,8`. The seeded upgrade applied only V8 after V7 and compared complete pre- and post-upgrade row snapshots in faculties, degrees, batches, users, notices, polls, poll options, poll votes and Ledger entries. All nine tables matched, and the booking exclusion constraint was present and validated.

A non-superuser database owner installed `btree_gist` on the isolated server. An unprivileged role without database CREATE permission was denied. Ensure the target instance offers the extension and the migration role can install it, or have the database owner install it before deployment. Flyway reported PostgreSQL 18.6 as newer than its tested maximum, PostgreSQL 17. The verification used the repository’s locked version. Keep the migration sequence ordered. For any environment that already has V8 but lacks V6, V6.5 or V7, coordinate a separate deployment plan before using it. V9 Calendar and V10 Onboarding remain future integrations.

## Executed results

Counts describe separate test inventories and their final results. Nested backend counts are included in the Maven total.

| Suite | Pass | Fail | Error | Skip | TODO |
| --- | ---: | ---: | ---: | ---: | ---: |
| Maven package, all enabled tests | 597 | 0 | 0 | 0 | 0 |
| Frontend complete unit and Chromium fixture inventory (317 + 58) | 375 | 0 | 0 | 0 | 0 |
| Real Booking and IAM browser acceptance | 86 | 0 | 0 | 0 | 0 |
| Real Workspace and Ledger receipt browser acceptance | 32 | 0 | 0 | 0 | 1 |
| Real Noticeboard and Polling browser acceptance | 30 | 0 | 0 | 0 | 0 |
| Real four-service refresh and duplicate-write browser checks | 3 | 0 | 0 | 0 | 0 |
| Seeded V7 to V8 migration | 1 | 0 | 0 | 0 | 0 |
| Python demo-seeder safety inventory | 5 | 0 | 0 | 0 | 0 |
| **Total** | **1,129** | **0** | **0** | **0** | **1** |

The Maven total covers 79 booking, 4 IAM, 27 Noticeboard, 33 Polling, 5 poll concurrency and 6 Ledger PostgreSQL tests, plus 443 remaining tests. Locked dependency installation, TypeScript, ESLint, the Next.js production build, Java 25 compilation and executable JAR packaging all succeeded. The existing Academic Administration TODO reproduces its direct API authentication issue. It remains separately scoped. Chromium viewport coverage includes mobile widths using desktop Chromium. Physical mobile browsers and target PostgreSQL extension grants are outside these results.

### Local artifacts

- Booking desktop and mobile screenshots: [/private/tmp/campuscore-t8b-live-eaqr92p6/evidence/main-rep-review-1440.png](/private/tmp/campuscore-t8b-live-eaqr92p6/evidence/main-rep-review-1440.png) and [/private/tmp/campuscore-t8b-live-eaqr92p6/evidence/main-rep-review-320.png](/private/tmp/campuscore-t8b-live-eaqr92p6/evidence/main-rep-review-320.png). The same directory contains all five roles’ viewport captures and per-check JSON.
- Workspace screenshots: `/private/tmp/campuscore-t8b-live-eaqr92p6/workspace-evidence`.
- Combined verification logs: `backend/target/final51/`, including `final-regressions.log`, `unit`, `chromium-fixtures.log`, `build`, `browser-confirmed.log`, `workspace-browser-confirmed.log`, `notice-browser-confirmed.log`, `cross-browser-confirmed.log`, `final-upgrade.log` and `seeder.log`.
- Detailed Maven log and private service logs are under `/private/tmp/campuscore-t8b-live-eaqr92p6`. Keep generated runtime state and login fixtures private.

## Reproduction and CI coordination

Use Java 25, Maven, a recent Node.js, PostgreSQL tools, `lsof` on macOS, and a compatible local Playwright/Chromium installation. Set `PLAYWRIGHT_MODULE` to the absolute playwright-core module path and `PLAYWRIGHT_EXECUTABLE_PATH` to its Chromium executable. Run from the T8B checkout and set `PG_BIN` to the PostgreSQL bin directory.

```sh
(cd frontend && npm ci)
python3 backend/scripts/verify_t8b_fullstack.py prepare --pg-bin "$PG_BIN"
# Set STATE to the PRIVATE_STATE path printed by prepare.
python3 backend/scripts/verify_t8b_fullstack.py build --state "$STATE"
(cd frontend && npx tsc --noEmit && npm run lint && node --test tests/*.test.mjs)
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s backend/scripts -p test_seed_t8b_demo.py
python3 backend/scripts/verify_t8b_fullstack.py regressions --state "$STATE"
PYTHONDONTWRITEBYTECODE=1 python3 backend/scripts/verify_t8b_v7_upgrade.py --state "$STATE"
python3 backend/scripts/verify_t8b_fullstack.py start --state "$STATE"
python3 backend/scripts/verify_t8b_fullstack.py browser --state "$STATE"
python3 backend/scripts/verify_t8b_fullstack.py cross-browser --state "$STATE"
python3 backend/scripts/verify_t8b_fullstack.py notice-browser --state "$STATE"
python3 backend/scripts/verify_t8b_fullstack.py workspace-browser --state "$STATE"
python3 backend/scripts/verify_t8b_fullstack.py stop --state "$STATE"
```

For issue #52, the backend opt-ins are `IAM_INTEGRATION_TESTS`, `NOTICEBOARD_POSTGRES_TESTS` (also enables Polling), `LEDGER_POSTGRES_TESTS` and `T8B_POSTGRES_TESTS`, with their matching `*_TEST_DB_*` settings. Booking also requires `T8B_TEST_PGDATA` and the private cluster marker created by the helper. The helper provisions separate test databases and enables the real IAM browser workflow when both Playwright paths are set. CI reports skipped backend suites, requires the PostgreSQL Slot Matcher suite to run, and executes the frontend unit suite plus production Chromium suites for Noticeboard, Booking, Slot Matcher consent and onboarding session renewal. Separate cross-service runners remain available through the helper and use its disposable private cluster.

## Git handoff

The resolved merge remains staged. Both diff whitespace checks pass, there are no unresolved paths, and all application changes are in the intended T8B worktree. The original CampusCore worktree and demonstration environments were preserved. The isolated verification services were stopped. The feature HEAD remains at the pre-merge checkpoint. The merge commit, push and PR #51 review actions await explicit approval.

## Changed files

The list is relative to the original feature HEAD. It includes incoming main files alongside changes made specifically for the merge. The conflict table also lists paths whose resolved contents match the original feature HEAD.

The staged merge changes **136 files** relative to the feature HEAD.

| Change | Path | Purpose |
| --- | --- | --- |
| A | `.github/workflows/ci.yml` | Incoming CI workflow from PR #44. |
| M | `backend/scripts/verify_t8b_fullstack.py` | Isolated Ledger and IAM activation, browser runners and verified shutdown. |
| A | `backend/scripts/verify_t8b_v7_upgrade.py` | Seeded V7 upgrade with history and table snapshot checks. |
| M | `backend/src/main/java/com/campuscore/backend/config/SecurityConfig.java` | Combine booking matchers with Noticeboard moderation authorization. |
| A | `backend/src/main/java/com/campuscore/backend/controller/LedgerController.java` | Ledger HTTP API. |
| M | `backend/src/main/java/com/campuscore/backend/controller/NoticeController.java` | Notice HTTP API. |
| A | `backend/src/main/java/com/campuscore/backend/controller/PollController.java` | Poll HTTP API. |
| M | `backend/src/main/java/com/campuscore/backend/dto/BatchRequestDto.java` | Batch request API payload. |
| M | `backend/src/main/java/com/campuscore/backend/dto/BatchResponseDto.java` | Batch response API payload. |
| M | `backend/src/main/java/com/campuscore/backend/dto/CurrentSessionDto.java` | Current session API payload. |
| A | `backend/src/main/java/com/campuscore/backend/dto/DegreeOptionDto.java` | Degree option API payload. |
| A | `backend/src/main/java/com/campuscore/backend/dto/LedgerEntryRequestDto.java` | Ledger entry request API payload. |
| A | `backend/src/main/java/com/campuscore/backend/dto/LedgerEntryResponseDto.java` | Ledger entry response API payload. |
| A | `backend/src/main/java/com/campuscore/backend/dto/LedgerReversalRequestDto.java` | Ledger reversal request API payload. |
| A | `backend/src/main/java/com/campuscore/backend/dto/LedgerSummaryResponseDto.java` | Ledger summary response API payload. |
| M | `backend/src/main/java/com/campuscore/backend/dto/NoticeRequestDto.java` | Notice request API payload. |
| M | `backend/src/main/java/com/campuscore/backend/dto/NoticeResponseDto.java` | Notice response API payload. |
| A | `backend/src/main/java/com/campuscore/backend/dto/PollRequestDto.java` | Poll request API payload. |
| A | `backend/src/main/java/com/campuscore/backend/dto/PollResultsDto.java` | Poll results API payload. |
| A | `backend/src/main/java/com/campuscore/backend/dto/VoteRequestDto.java` | Vote request API payload. |
| M | `backend/src/main/java/com/campuscore/backend/entity/Batch.java` | Batch persistence model. |
| A | `backend/src/main/java/com/campuscore/backend/entity/LedgerEntry.java` | Ledger entry persistence model. |
| M | `backend/src/main/java/com/campuscore/backend/entity/Notice.java` | Notice persistence model. |
| A | `backend/src/main/java/com/campuscore/backend/entity/Poll.java` | Poll persistence model. |
| A | `backend/src/main/java/com/campuscore/backend/entity/PollOption.java` | Poll option persistence model. |
| A | `backend/src/main/java/com/campuscore/backend/entity/PollVote.java` | Poll vote persistence model. |
| A | `backend/src/main/java/com/campuscore/backend/enums/LedgerScope.java` | Ledger scope enum contract. |
| A | `backend/src/main/java/com/campuscore/backend/enums/LedgerTransactionType.java` | Ledger transaction type enum contract. |
| M | `backend/src/main/java/com/campuscore/backend/enums/NoticeAudience.java` | Notice audience enum contract. |
| A | `backend/src/main/java/com/campuscore/backend/exception/FileSizeLimitExceededException.java` | File size limit exceeded exception error handling. |
| M | `backend/src/main/java/com/campuscore/backend/exception/GlobalExceptionHandler.java` | Map receipt validation and storage failures to API responses. |
| M | `backend/src/main/java/com/campuscore/backend/repository/BatchRepository.java` | Batch database access. |
| A | `backend/src/main/java/com/campuscore/backend/repository/LedgerEntryRepository.java` | Ledger entry database access. |
| A | `backend/src/main/java/com/campuscore/backend/repository/LedgerTotals.java` | Project coherent financial totals in one query. |
| M | `backend/src/main/java/com/campuscore/backend/repository/NoticeRepository.java` | Notice database access. |
| A | `backend/src/main/java/com/campuscore/backend/repository/PollOptionRepository.java` | Poll option database access. |
| A | `backend/src/main/java/com/campuscore/backend/repository/PollRepository.java` | Poll database access. |
| A | `backend/src/main/java/com/campuscore/backend/repository/PollVoteRepository.java` | Poll vote database access. |
| A | `backend/src/main/java/com/campuscore/backend/service/AccountScope.java` | Represent actor faculty, degree and batch scope. |
| M | `backend/src/main/java/com/campuscore/backend/service/BatchService.java` | Batch business logic. |
| M | `backend/src/main/java/com/campuscore/backend/service/CurrentSessionService.java` | Current session business logic. |
| A | `backend/src/main/java/com/campuscore/backend/service/LedgerService.java` | Ledger business logic. |
| A | `backend/src/main/java/com/campuscore/backend/service/LocalStorageService.java` | Validate and store receipt files locally. |
| M | `backend/src/main/java/com/campuscore/backend/service/NoticeService.java` | Notice business logic. |
| A | `backend/src/main/java/com/campuscore/backend/service/NoticeVisibility.java` | Apply audience-aware Noticeboard visibility. |
| A | `backend/src/main/java/com/campuscore/backend/service/PollService.java` | Poll business logic. |
| A | `backend/src/main/java/com/campuscore/backend/service/StorageService.java` | Define the reusable receipt storage contract. |
| M | `backend/src/main/resources/application.yml` | Incoming T7 receipt storage and multipart settings. |
| A | `backend/src/main/resources/db/migration/V6.5__add_polling_and_notice_scoping.sql` | Add V6.5 audience guarantees and polling tables, byte-identical to main. |
| A | `backend/src/main/resources/db/migration/V6__add_batch_number_to_batches.sql` | Add V6 batch numbers, byte-identical to main. |
| A | `backend/src/main/resources/db/migration/V7__create_ledger_entries.sql` | Add Ledger schema, byte-identical to main. |
| A | `backend/src/test/java/com/campuscore/backend/controller/LedgerControllerTest.java` | Backend regression for ledger controller. |
| A | `backend/src/test/java/com/campuscore/backend/controller/LedgerReceiptControllerTest.java` | Backend regression for ledger receipt controller. |
| M | `backend/src/test/java/com/campuscore/backend/integration/FacilityBookingPostgresIntegrationTest.java` | Select the real application and verify exact successful V8 history. |
| A | `backend/src/test/java/com/campuscore/backend/integration/LedgerPostgresIntegrationTest.java` | Backend regression for ledger postgres integration. |
| A | `backend/src/test/java/com/campuscore/backend/integration/MultipartLimitsTest.java` | Check receipt upload limits. |
| M | `backend/src/test/java/com/campuscore/backend/integration/NoticePostgresIntegrationTest.java` | Keep audience constraints and verify exact successful V8 history. |
| A | `backend/src/test/java/com/campuscore/backend/integration/PollConcurrencyPostgresIntegrationTest.java` | Verify simultaneous voting and closure behavior. |
| A | `backend/src/test/java/com/campuscore/backend/integration/PollPostgresIntegrationTest.java` | Bring in the PostgreSQL poll suite with whitespace cleanup. |
| M | `backend/src/test/java/com/campuscore/backend/security/CurrentSessionSecurityTest.java` | Backend regression for current session security. |
| M | `backend/src/test/java/com/campuscore/backend/security/NoticeEndpointSecurityTest.java` | Backend regression for notice endpoint security. |
| A | `backend/src/test/java/com/campuscore/backend/security/PollEndpointSecurityTest.java` | Backend regression for poll endpoint security. |
| M | `backend/src/test/java/com/campuscore/backend/security/SecurityRegressionTest.java` | Backend regression for security regression. |
| A | `backend/src/test/java/com/campuscore/backend/service/BatchNumberTest.java` | Backend regression for batch number. |
| M | `backend/src/test/java/com/campuscore/backend/service/BatchServiceTest.java` | Backend regression for batch service. |
| A | `backend/src/test/java/com/campuscore/backend/service/LedgerReceiptTest.java` | Backend regression for ledger receipt. |
| A | `backend/src/test/java/com/campuscore/backend/service/LedgerServiceTest.java` | Backend regression for ledger service. |
| A | `backend/src/test/java/com/campuscore/backend/service/LocalStorageServiceTest.java` | Backend regression for local storage service. |
| M | `backend/src/test/java/com/campuscore/backend/service/NoticeServiceTest.java` | Backend regression for notice service. |
| A | `backend/src/test/java/com/campuscore/backend/service/NoticeVisibilityTest.java` | Backend regression for notice visibility. |
| A | `backend/src/test/java/com/campuscore/backend/service/PollServiceTest.java` | Backend regression for poll service. |
| A | `docs/T8B_FINAL_INTEGRATION_VERIFICATION.md` | Combined verification and handoff. |
| A | `docs/ci-checks.md` | Incoming CI coverage and reproduction guide. |
| A | `frontend/src/app/api/ledger/[entryId]/receipt/route.ts` | Authorize and stream Ledger receipts. |
| A | `frontend/src/app/api/ledger/[entryId]/reverse/route.ts` | Proxy reversals. |
| A | `frontend/src/app/api/ledger/context/route.ts` | Resolve authenticated Ledger scope. |
| A | `frontend/src/app/api/ledger/route.ts` | Proxy scoped entries and entry creation. |
| A | `frontend/src/app/api/ledger/summary/route.ts` | Proxy scoped summary data. |
| A | `frontend/src/app/api/notices/[noticeId]/route.ts` | Proxy representative moderation and deletion. |
| A | `frontend/src/app/api/notices/degrees/route.ts` | Proxy degree options. |
| M | `frontend/src/app/api/notices/route.ts` | Proxy scoped reads and publication. |
| A | `frontend/src/app/api/polls/[pollId]/close/route.ts` | Proxy closure. |
| A | `frontend/src/app/api/polls/[pollId]/results/route.ts` | Proxy results. |
| A | `frontend/src/app/api/polls/[pollId]/votes/route.ts` | Proxy ballot submission. |
| A | `frontend/src/app/dashboard/ledger/page.tsx` | Mount the Ledger dashboard in the shared workspace. |
| M | `frontend/src/components/academic/BatchModal.tsx` | Edit the V6 batch number. |
| M | `frontend/src/components/academic/BatchTable.tsx` | Display the V6 batch number. |
| A | `frontend/src/components/ledger/EntryModal.tsx` | Collect Ledger entry fields and optional receipt upload. |
| A | `frontend/src/components/ledger/LedgerDashboardImproved.tsx` | Display Ledger balances, entries, receipt actions and reversals. |
| A | `frontend/src/components/ledger/Modal.tsx` | Provide the common Ledger dialog structure. |
| A | `frontend/src/components/ledger/ReceiptModal.tsx` | Present an authorized receipt. |
| A | `frontend/src/components/ledger/ReversalModal.tsx` | Collect and confirm a reversal reason. |
| A | `frontend/src/components/notices/DeleteNoticeControl.tsx` | Provide confirmation and feedback for permitted deletion. |
| M | `frontend/src/components/notices/NoticeBoardFeed.tsx` | Apply audience-based tab and feed updates. |
| M | `frontend/src/components/notices/NoticeCard.tsx` | Render embedded polls and moderation actions. |
| M | `frontend/src/components/notices/NoticeComposer.tsx` | Collect authorized audience, degree and optional poll inputs. |
| A | `frontend/src/components/notices/PollCard.tsx` | Render voting, results and closure controls. |
| M | `frontend/src/components/workspace/DashboardHome.tsx` | Keep Booking quick access with the incoming Home feed. |
| M | `frontend/src/components/workspace/WorkspaceShell.tsx` | Keep both Booking and role-scoped Ledger navigation. |
| A | `frontend/src/lib/ledger-context.ts` | Define or resolve authenticated Ledger scope. |
| A | `frontend/src/lib/ledger-proxy.ts` | Forward authenticated Ledger requests and receipts. |
| M | `frontend/src/lib/notice-context.ts` | Define or resolve authorized Noticeboard context. |
| M | `frontend/src/lib/notice-contract.ts` | Validate notice audience and publishing data. |
| A | `frontend/src/lib/notice-delete-proxy.ts` | Forward authorized notice moderation. |
| A | `frontend/src/lib/notice-tabs.ts` | Map notice audiences to Academics and Campus Life. |
| A | `frontend/src/lib/poll-contract.ts` | Validate and type poll requests and results. |
| A | `frontend/src/lib/poll-proxy.ts` | Forward authorized poll actions using server-held credentials. |
| M | `frontend/src/services/academicService.ts` | Send the V6 batch number contract. |
| A | `frontend/src/services/batchPayload.ts` | Encode batch number consistently. |
| A | `frontend/src/services/ledgerService.ts` | Same-origin client operations for ledger. |
| M | `frontend/src/services/mockAcademicStore.ts` | Match the local academic fixtures to the V6 model. |
| M | `frontend/src/services/noticeService.ts` | Support degree choices and notice moderation through the shared client. |
| A | `frontend/src/services/pollService.ts` | Same-origin client operations for poll. |
| M | `frontend/src/services/refresh-client.ts` | Shared refresh generations, bounded replay, custom transport and abort handling. |
| M | `frontend/src/types/academic.ts` | Shared frontend academic types. |
| A | `frontend/src/types/ledger-context.ts` | Define or resolve authenticated Ledger scope. |
| A | `frontend/src/types/ledger.ts` | Shared frontend ledger types. |
| M | `frontend/src/types/notice-context.ts` | Define or resolve authorized Noticeboard context. |
| M | `frontend/src/types/notice.ts` | Shared frontend notice types. |
| M | `frontend/tests/auth.test.mjs` | Preserve expanded route, token and prefetch regression coverage. |
| A | `frontend/tests/batch-payload.test.mjs` | Frontend regression for batch payload. |
| M | `frontend/tests/booking-live.integration.mjs` | Verify full migration history and use Campus Life for faculty notices. |
| A | `frontend/tests/booking-refresh-shared.test.mjs` | Retain booking refresh regression cases. |
| A | `frontend/tests/cross-module-live.integration.mjs` | Exercise real shared refresh and duplicate ballot and reversal races. |
| A | `frontend/tests/ledger-context.test.mjs` | Frontend regression for ledger context. |
| A | `frontend/tests/ledger-dashboard-render.test.mjs` | Frontend regression for ledger dashboard render. |
| A | `frontend/tests/ledger-proxy.test.mjs` | Frontend regression for ledger proxy. |
| A | `frontend/tests/ledger-service.test.mjs` | Frontend regression for ledger service. |
| A | `frontend/tests/notice-batch-contract.test.mjs` | Frontend regression for notice batch contract. |
| A | `frontend/tests/notice-delete-proxy.test.mjs` | Frontend regression for notice delete proxy. |
| M | `frontend/tests/notice-live.integration.mjs` | Verify live audience permissions, moderation and polling through V8. |
| A | `frontend/tests/notice-tabs.test.mjs` | Frontend regression for notice tabs. |
| M | `frontend/tests/notice-ui.test.mjs` | Frontend regression for notice ui. |
| A | `frontend/tests/poll-proxy.test.mjs` | Frontend regression for poll proxy. |
| M | `frontend/tests/refresh-shared.test.mjs` | Retain incoming Polling and Ledger refresh regression cases. |
| M | `frontend/tests/workspace-live.integration.mjs` | Verify full migration history, shared navigation and protected receipt bytes. |
