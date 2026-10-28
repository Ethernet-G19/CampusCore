# Noticeboard Stage 2.5 verification

Use Java 25. Run commands from `backend`.

## Checks that do not need a database

```sh
./mvnw -q -DskipTests compile
./mvnw -DargLine="-javaagent:${HOME}/.m2/repository/org/mockito/mockito-core/5.17.0/mockito-core-5.17.0.jar" \
  -Dtest='*Notice*Test,SecurityRegressionTest,JwtServiceTest,RefreshTokenServiceTest' test
```

The Java agent uses the Mockito version already provided by the project. If Maven's
local repository is elsewhere, adjust that jar path. It avoids Java 25's blocked
dynamic agent attachment without changing production configuration.

`NoticeEndpointSecurityTest` runs the real NoticeController, NoticeService,
JwtAuthenticationFilter, JwtService, UserDetailsServiceImpl and SecurityConfig.
Only its three repositories are mocked. It sends actual signed Bearer JWTs through
Spring Security and covers all five roles. These are not PostgreSQL verification.

`NoticeValidationExceptionHandlerTest` verifies Noticeboard validation returns 400
and unrelated IllegalArgumentException still follows the original generic 500 path.

## Opt-in PostgreSQL tests

`NoticePostgresIntegrationTest` uses real repositories, the real service/controller,
Spring Security and Flyway V1-V5. It uses MockMvc, so no HTTP listening port is needed.
The PostgreSQL server must already be running; the test never installs or starts it.

1. Choose a local PostgreSQL server and use its matching client tools. Supply the
   actual credentials of a local account authorized to create a test database.
   Do not point the test at the application's development database.
2. Create a **new** database named `campuscore_noticeboard_test`. For example, with
   the real PostgreSQL role in PGUSER:

   ```sh
   createdb -h localhost -U "$PGUSER" campuscore_noticeboard_test
   ```

   If that name already exists, stop and inspect it or choose a different new name
   ending in `_test`. Do not empty or recreate an existing database.
3. Supply these values through your terminal or IDE environment (keep credentials
   out of source control and command history):

   ```text
   NOTICEBOARD_POSTGRES_TESTS=true
   NOTICEBOARD_TEST_DB_URL=jdbc:postgresql://localhost:5432/campuscore_noticeboard_test
   NOTICEBOARD_TEST_DB_USERNAME=<the actual local test role>
   NOTICEBOARD_TEST_DB_PASSWORD=<that role's actual password>
   ```

   An explicitly empty password is accepted only if your local account actually
   uses passwordless authentication. The test never assumes one. The URL must be
   loopback, the database name must end in `_test`, and URL parameters and embedded
   credentials are rejected. A non-default port is supported.
4. Run only the Noticeboard PostgreSQL suite:

   ```sh
   ./mvnw -DargLine="-javaagent:${HOME}/.m2/repository/org/mockito/mockito-core/5.17.0/mockito-core-5.17.0.jar" \
     -Dtest=NoticePostgresIntegrationTest test
   ```

   With the flag absent the suite is explicitly skipped. With the flag enabled,
   missing credentials, connection errors, or migration failures fail the run;
   they are not silently converted into skips.

Each run creates a unique `noticeboard_test_<UUID>` schema and restricts both
Flyway and Hibernate to it. The console prints its name. Flyway cleaning and
automatic baselining are disabled, migration validation is enabled, and Hibernate
only validates the schema. Each test's fixture writes roll back afterward. The
schema and Flyway history remain available for inspection; there is no automatic
drop, truncate, reset, or deletion. Repeated runs retain additional small schemas.

The tests verify exact visible notice IDs for both faculties, users without a
faculty, both categories and deliberately different timestamps. They also check
all five roles through the real endpoints, author identity/timestamp persistence,
V1-V5 history, the installed constraint, and PostgreSQL rejection of both invalid
audience/faculty combinations. The rejected inserts use savepoints inside test
transactions, so they cannot leave invalid records behind.

## Inspecting the retained migration result

Use the schema name printed by the successful run. In psql, substitute that name:

```sql
SELECT version, script, checksum, success
FROM noticeboard_test_REPLACE_WITH_PRINTED_UUID.flyway_schema_history
ORDER BY installed_rank;

SELECT conname, convalidated, pg_get_constraintdef(oid)
FROM pg_constraint
WHERE conrelid = 'noticeboard_test_REPLACE_WITH_PRINTED_UUID.notices'::regclass;
```

A successful fresh-schema test verifies V5 against PostgreSQL, but does not prove
an upgrade of your existing development database. To rehearse that separately,
make a `pg_dump -Fc` backup and restore it into another **new** local database
using `pg_restore --exit-on-error` without cleaning. Inspect the copied Flyway
history and take before/after row counts. Point a separate application run
explicitly at that copy, keep `ddl-auto=validate`, `clean-disabled=true`,
`validate-on-migrate=true`, and target version 5. Confirm startup validation and
successful V5 history before considering a run on the original database.

If V5 is already applied, preserve the exact applied file. Any missing constraint
requires a new migration after review. Stop on checksum mismatches; never repair
history to conceal changes. No migration file is edited by these tests.

Do not enable IAM_INTEGRATION_TESTS for this workflow: the older IAM integration
suite has its own schema-dropping cleanup. No existing database or schema needs
to be removed for Noticeboard verification.
