# Onboarding and representative management contract

Ticket 10 is served inside the existing Workspace shell at `/dashboard/onboarding`.
The old `/admin/users` browser path is retained as a role-checked redirect to that
page. The app's same-origin routes under `/api/admin/onboarding` and `/api/admin`
are frontend proxies; Spring remains the authoritative API and authorization layer.

The canonical Spring contracts remain:

- `POST /api/v1/admin/invite-students/bulk` for bulk student invitations.
- `POST /api/v1/admin/users/{userId}/promote-sub-rep` and
  `POST /api/v1/admin/users/{userId}/demote-sub-rep` for representative changes.
- `GET /api/v1/admin/roster` for scoped roster reads. `page` is zero-based,
  `size` defaults to 20 and is limited to 100, and `search` is trimmed and limited
  to 200 characters. The response includes `items`, `page`, `size`, `totalElements`,
  `totalPages`, `hasNext`, and `hasPrevious`.

The frontend bulk invitation and representative proxies call those existing Spring
routes. They do not introduce alternate backend action contracts. Roster filters,
search, totals, and page contents are calculated only after the actor's organization
scope has been resolved; out-of-scope account existence is not returned in bulk
invitation results.

The review's requested server-side roster behavior is exposed by Spring and passed
through the Next.js proxy to the Workspace UI. Ordering is newest invitation/account
first, then normalized email and account ID for stable page boundaries.

## Compatibility and renewal

`POST /api/v1/admin/magic-links/bulk` is an alias for the bulk invitation endpoint.
`PATCH /api/v1/admin/users/{userId}/sub-rep` accepts `{"role":"SUB_REP"}`
or `{"role":"STUDENT"}` and uses the same scope checks as the existing POST actions.
The `/admin/users` redirect remains available.

Every renewal calls Spring; Next.js never retains completed credentials. Spring serializes
rotation and logout on the account lock. Logout revokes the presented refresh token's
rotation chain, including its successor when logout presents a predecessor; independent
login sessions remain renewable. Access JWTs keep
the configured lifetime. An already issued access JWT remains valid until its expiry;
logout revokes renewal and clears browser cookies.

Invitation issuance, resend, cancellation and redemption serialize by normalized email
using a transaction-scoped PostgreSQL advisory lock. Bulk delivery has an independent
transaction per recipient; delivery errors roll back that recipient's token insertion.
Valid same-batch Student-to-Sub-Rep appointment resends remain supported.
