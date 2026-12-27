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
