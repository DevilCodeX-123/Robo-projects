# Audit & hardening notes

## Deploy blockers fixed
- **Render build would fail**: `NODE_ENV=production` made `npm install` skip devDependencies (vite/tailwind). Build script now uses `npm ci --include=dev` for the frontend; Node 22 pinned (mongoose 9 needs ≥20.19).
- **Same-origin POST/PUT returned 500** on the deployed single-service app (CORS rejected the browser's own `Origin`). Same-origin is now allowed; foreign origins just get no CORS headers.
- **Startup auto-seed wiped the database** whenever no *active* component existed (e.g. all archived). Seeding now only happens when there are no users and no components at all, and the seed script refuses to run in production without `SEED_FORCE=true`.
- Production no longer silently falls back to the ephemeral JSON file, no longer seeds public demo accounts (`password123`), and creates the first admin from `ADMIN_EMAIL`/`ADMIN_PASSWORD`. Refuses to start with demo auth on or a weak `JWT_SECRET`.
- Dependencies: 2 critical + 1 high advisories (mongodb driver, body-parser, qs) fixed by upgrading mongoose to 9.x. **`npm audit` is now clean.**

## Backend bugs fixed
- A request could be approved/rejected in *any* status → stock double-reserved, or rejected while reserved. Review now only allowed on pending requests; approved qty must be a whole number ≤ requested; all-zero approval rejected.
- `NaN` / fractional / negative quantities accepted in requests, stock adjustments and component creation (could write `NaN` stock). All validated.
- Duplicate component lines in one request are merged before the stock check.
- Issue/return were not all-or-nothing; now pre-validated and persisted from a copy. Empty returns rejected.
- Admin edits could break `Total = Available + Reserved + Issued + Damaged`; invariant now enforced. Components with reserved/issued units can't be archived/deleted.
- Password hashes leaked from admin endpoints (role/status/create user). Stripped.
- Admins could demote/suspend/delete themselves. Blocked.
- Registration: email not lower-cased (user couldn't log in), no password length/email checks, duplicate membership IDs. Fixed.
- In MongoDB mode `req.user` was a spread Mongoose document (profile fields `undefined`) and rejected-request items were corrupted by spreading subdocuments. Fixed.
- Local-store notifications for SENIOR/INVENTORY_MANAGER were visible to every user. Fixed.
- Invalid regex in search (`(`) → 500 / ReDoS. Escaped. Component-code generation broke for categories like `C++`.
- CSV export: quotes broke columns and `=…` cells were formula-injectable. Escaped.
- Default passwords (`password123`, `senior123`) are no longer created in production.
- Added login/register rate limiting (30 / 15 min / IP), security headers, JSON 404 for unknown `/api` routes, 400 for malformed JSON, graceful shutdown, atomic JSON-store writes, `runValidators` on updates.

## Frontend bugs fixed
- `Box` icon not imported in `InventoryManagerView` (ReferenceError when rendered).
- Login form claimed the password was optional / defaulted to `password123` and that accounts are auto-created; it is required and they are not.
- `INVENTORY_MANAGER` had no way to reach any management screen; now gets the management dashboard.
- Request form: invalid/past return date now shows a clear message.

## Known limitations (not changed)
- MongoDB code paths could not be tested here (no mongod available, network blocked). They were reviewed and the logic is shared with the tested local store, but do a smoke test against Atlas after first deploy.
- Members can mark their own issued items as returned (`MyRequestsView`), which restocks inventory without staff verification. Restrict `POST /inventory/return` to staff if that is not intended.
- Resolving a maintenance ticket does not move units out of `damagedStock`.
- Stock changes across several components are not multi-document transactions; failures are rolled back manually.
- `InventoryManagerView` is not wired into navigation (dead code); `ManagementDashboard` is the live admin UI.
- Frontend bundle is ~900 kB (233 kB gzip); consider code-splitting.
