# T8B backend verification

Current booking review permissions and reproduction steps are in the [Main Rep verification record](../docs/T8B_MAIN_REP_VERIFICATION.md).

**Historical baseline: [T8A–T8B master integration — December 16, 2026](../docs/T8B_MASTER_INTEGRATION_VERIFICATION.md).**
398 backend, 239 frontend unit, 54 fixture UI, 79 real booking full-stack,
31 workspace and 23 Noticeboard checks passed with zero failures/skips.
The shared shell is now integrated; earlier implementation/environment statements
below are historical. Use the current report for the running review URL.

[Latest UI refinements and user-reported manual QA — December 7, 2026](../docs/T8B_UI_REFINEMENT_VERIFICATION.md)
records 398 backend, 215 frontend unit, 54 browser and 43 real full-stack passes,
with no skips, plus separate demonstration data. Earlier results below are historical.

The final December 2, 2026 [real full-stack verification report](../docs/T8B_FULLSTACK_VERIFICATION.md)
supersedes the checkpoint totals below: 396 backend cases passed, with no skips,
including the formerly disabled IAM and Noticeboard database suites.

For the subsequent frontend implementation, backend review correction, and current
test results, see [Facility booking UI and verification](../frontend/BOOKINGS_UI.md).
The results below record the earlier backend checkpoint.

## Permissions and booking behavior

| Role | Create/edit facilities | Pending queue and decisions | Browse/request | Cancel |
| --- | --- | --- | --- | --- |
| SYSTEM_ADMIN | Global | Global, including own | Global | Own eligible |
| FACULTY_ADMIN | Own faculty | Own faculty, including own | Own faculty | Own eligible |
| MAIN_REP | Denied | Others’ requests for own faculty’s facilities, across degrees and batches | Own faculty | Own eligible |
| SUB_REP | Denied | Denied | Own faculty | Own eligible |
| STUDENT | Denied | Denied | Own faculty | Own eligible |

Main Rep review requires a current faculty, degree and batch with matching academic hierarchy.
Missing or inconsistent assignments and direct self-review return 403. Foreign booking
IDs return 404 for otherwise authorized faculty-scoped reviewers. Own requests remain in My Bookings.

Spring Security restricts the endpoint methods. Services independently reload the
active account and enforce faculty scope and ownership. An unassigned account
cannot access faculty facilities; SYSTEM_ADMIN retains global access. Out-of-scope
resource lookups return 404. Role denial and cancellation ownership failures return
403. Client-supplied requester, reviewer and status fields cannot establish authority.

PENDING may become APPROVED, REJECTED or CANCELLED. APPROVED may become CANCELLED.
REJECTED and CANCELLED are terminal; repeated transitions return 409. Requests and
approvals require a start strictly in the future and end strictly after start.
Cancellation requires the requester and a start still in the future. Review audit
fields survive cancellation. Inactive facilities reject new requests and approvals
but permit eligible cancellation and rejection.

Inputs use Instant timestamps with an offset. The service truncates to PostgreSQL
microsecond precision before rechecking the range, rejecting any collapsed range.
All service writes acquire the facility lock before a booking lock. Review reads
the booking after acquiring these locks, preventing stale decisions from overwriting
the winner. Only APPROVED records reserve a half-open interval [start, end).

V8 installs `btree_gist` and the partial exclusion constraint
`ex_facility_bookings_approved_overlap`. The database constraint protects INSERT and
UPDATE paths independently of the service lock and overlap precheck. Named exclusion
failures return a fixed 409 message without SQL details. PostgreSQL structured error
metadata supplies the constraint name when Hibernate omits it; other integrity
failures are not presented as booking overlap conflicts.

## API contract

All paths below begin with `/api/v1`. Authentication uses the existing Bearer JWT
filter. This backend change does not change browser token handling.

| Method and path | Behavior |
| --- | --- |
| GET /facilities | Authorized catalogue; administrators also see inactive facilities |
| POST /facilities | Create with name, location, optional description, positive capacity and facultyId |
| PATCH /facilities/{id} | Partial name, location, description, capacity or active update; faculty is immutable |
| GET /facilities/{id}/availability?date=YYYY-MM-DD | Busy ranges clipped to the selected day, without requester or purpose |
| POST /bookings | Request with facilityId, startTime, endTime and purpose; always starts PENDING |
| GET /bookings/me | Authenticated requester's bookings within authorized faculty scope |
| PATCH /bookings/{id}/cancel | Cancel own eligible booking |
| GET /bookings/pending | Pending bookings in reviewer scope, excluding the Main Rep’s own requests |
| PATCH /bookings/{id}/approve | Approve after transition, time, active-facility and overlap rechecks |
| PATCH /bookings/{id}/reject | Reject a pending request |

Availability defaults to UTC. Optional `zone=Asia/Colombo` or another Java ZoneId
selects a local calendar day. Invalid zones, malformed dates and dates skipped by
a time-zone change return 400. An empty description clears its text on PATCH;
null means unchanged. A PATCH with no recognized field returns 400.

## Run the tests safely

Use Java 25, Maven, Python 3 and local PostgreSQL binaries that include `btree_gist`.
From `backend`, run:

```sh
python3 scripts/verify_t8b_postgres.py --pg-bin /path/to/postgresql/bin
```

The script creates a new cluster in a private temporary directory under `/tmp`,
chooses a loopback port, generates a temporary password, and creates a unique
`campuscore_t8b_<UUID>_test` database. It runs the full backend suite and JAR
packaging, then stops that cluster in a finally block. Data and logs remain for
inspection. It never connects to an existing PostgreSQL cluster or uses Flyway
clean or repair. No credentials are embedded in source or command-line arguments.

The Java test guard checks the URL, cluster marker, actual server data directory
and empty database before enabling Flyway. T8A, noticeboard, application and shared
database names are rejected. Existing IAM and noticeboard database suites are
explicitly disabled by the runner. With the T8B opt-in flag absent, its PostgreSQL
suite is skipped. An enabled suite fails if isolation checks or migration fail.

For a focused run:

```sh
python3 scripts/verify_t8b_postgres.py --pg-bin /path/to/postgresql/bin \
  --test FacilityBookingPostgresIntegrationTest
```

## Verified results and deployment limits

On November 26, 2026, Java 25 and PostgreSQL 18.6 verification completed with 383
cases: 366 passed, zero failures or errors, and 17 skipped (4 existing IAM and 13
existing noticeboard database cases). All 69 T8B PostgreSQL cases passed, including
five simultaneous overlapping HTTP approval races, same-booking competing decisions,
direct concurrent SQL writes, alternative repository writes, adjacency, faculty and
role isolation, stale JWT authority, ownership, time precision and timezone boundaries.
The eight exception-handler cases include real-driver structured metadata behavior.
Compilation and Spring Boot executable-JAR packaging passed.

Remote main and T8B contained only V1 through V5 when V8 was checked and created;
the existing migrations remain unchanged. Fresh Flyway history contains 1, 2, 3, 4,
5 and 8. No existing database was migrated. Deployment still requires the target
environment to provide `btree_gist` and an authorized migration role. Existing
Flyway emits a compatibility warning that its tested PostgreSQL support stops at
17; the disposable PostgreSQL 18.6 runs passed. No production compatibility claim
or existing-database upgrade verification is implied.

## Files changed in this backend stage

Java paths below are relative to `src/main/java/com/campuscore/backend` unless a
test path is stated. Earlier checkpoint files not listed here are preserved.

| File | Change |
| --- | --- |
| pom.xml | Expose the existing PostgreSQL driver at compile time for structured error metadata |
| config/BookingConfig.java | Wire booking Clock, rules and conflict checker |
| config/SecurityConfig.java | Add explicit T8B role rules and deny unrecognized T8B operations |
| controller/FacilityController.java | Catalogue, creation, partial update and availability endpoints |
| controller/BookingController.java | Request, own bookings, cancellation, queue and review endpoints |
| dto/FacilityAvailabilityDto.java | Private-detail-free day availability response |
| dto/FacilityUpdateDto.java | Validated partial update without faculty reassignment |
| entity/FacilityBooking.java | Guarded review/cancellation mutations and reviewer audit data |
| exception/BookingExceptionHandler.java | Scoped safe validation and genuine overlap error handling |
| exception/BookingValidationException.java | Booking input validation failure type |
| repository/FacilityRepository.java | Global and faculty catalogues and locking queries |
| repository/FacilityBookingRepository.java | Scoped own bookings, global queue, scalar lookup and booking lock |
| service/ApprovedBookingOverlapLookup.java | Update port documentation for its implemented adapter |
| service/BookingAccessPolicy.java | Reload active account and enforce manager/faculty access |
| service/BookingConflictChecker.java | Update documentation for integrated approval locking |
| service/BookingInputValidator.java | Validate inputs on direct service calls as well as REST requests |
| service/BookingRules.java | Update documentation for integrated service enforcement |
| service/BookingService.java | Transactional booking workflow with ownership, time and overlap checks |
| service/FacilityService.java | Scoped catalogue, management and day availability |
| service/RepositoryApprovedBookingOverlapLookup.java | Implement the overlap port with the scoped JPA query |
| src/main/resources/db/migration/V8__create_facilities_and_bookings.sql | Create facility/booking tables, checks, indexes and exclusion constraint |
| src/test/java/com/campuscore/backend/exception/BookingExceptionHandlerTest.java | Verify safe 409 classification and safe unrelated failures |
| src/test/java/com/campuscore/backend/integration/BookingPostgresSafetyTest.java | Reject existing, shared and malformed test targets |
| src/test/java/com/campuscore/backend/integration/BookingPostgresTestDatabase.java | Verify fresh private cluster/database before migration |
| src/test/java/com/campuscore/backend/integration/FacilityBookingPostgresIntegrationTest.java | Exercise real authorization, persistence and concurrency |
| scripts/verify_t8b_postgres.py | Create, verify and stop an isolated test cluster |
| T8B_TESTING.md | Record the contract, safety boundaries, test command and results |
