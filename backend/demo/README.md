# Facility Booking demonstration data

`facility-booking.json` contains fictional names, six realistic campus facilities
and eight illustrative bookings across two faculties and all five approved roles.
It contains no passwords or tokens and is independent of automated test fixtures.

`../scripts/seed_t8b_demo.py` requires an explicitly marked **empty** database in a
private T8B cluster. It will not reset, delete or replace existing data. It checks
owner-only state permissions, purpose, database name, cluster marker and actual
server data directory before any seeding. Never point it at a development,
Noticeboard, T8A, shared or production database.

To reproduce using a new disposable cluster, run the root-level full-stack helper's
`prepare` action and retain the printed private state path. Build and start the
real application using that state (see the full-stack verification report). Set
`purpose` to `T8B_DEMONSTRATION` in **that new private state file**, preserving mode
0600; do not display or copy the credentials. Then run from the repository root:

```sh
python3 backend/scripts/seed_t8b_demo.py --state /private/tmp/campuscore-t8b-live-NEW/state.json
```

For a persistent local runtime, the accepted private location is a new
`T8B-demo-*` directory under `~/Library/Application Support/CampusCore`, containing
a `campuscore-t8b-live-*` runtime. An operational copy of the full-stack helper can
use that explicit root while retaining its cluster/database identity checks.
Never reuse automated fixtures as the presentation database.

The seed uses normal backend APIs for hierarchy, account activation, facilities,
requests, approvals, rejection and cancellation. Only bootstrap invitation hashes
and one explicitly historical elapsed request are inserted/adjusted with SQL in
this newly created synthetic database. Security, time validation, transaction
locks and exclusion constraints remain enabled. No Flyway migration is added.

Generated credentials are stored in owner-only `demo-logins.txt` and
`demo-logins.json` within the private runtime; `demo-summary.json` records safe
presentation metadata. They must stay outside source control. Dates are relative
to the seeding day in Asia/Colombo. Reseeding requires another fresh database.

Isolation tests:

```sh
python3 -m unittest discover -s backend/scripts -p test_seed_t8b_demo.py
```
