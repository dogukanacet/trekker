# Trekker

Multi-tenant fleet and dispatch management platform. Dispatchers plan routes, assign vehicles and drivers, and track dispatch status; drivers see and advance only their own work; administrators manage users and, at platform level, the application's texts without a redeploy.

> **Try the live demo (no sign-up):** https://trekker-gilt.vercel.app/en/login, then click **Try the live demo**.
> Every visitor gets a private, temporary tenant with sample data, deleted after 24 hours.

| Dashboard                                    | Dispatches grid                                |
| -------------------------------------------- | ---------------------------------------------- |
| ![Dashboard](docs/screenshots/dashboard.png) | ![Dispatches](docs/screenshots/dispatches.png) |

| Route map                                    | Audit log                                    |
| -------------------------------------------- | -------------------------------------------- |
| ![Route map](docs/screenshots/route-map.png) | ![Audit log](docs/screenshots/audit-log.png) |

| Translation panel                                  |
| -------------------------------------------------- |
| ![Translations](docs/screenshots/translations.png) |

## Highlights

- **Multi-tenant by design.** Every query is scoped by tenant, every server action is authorized, and ids from the client are never trusted (IDOR checks on all mutations).
- **Role-based access control in three layers:** middleware route protection, `authorize()` in every server action, and UI that only shows what a role can do. Roles: `ADMIN`, `DISPATCHER`, `DRIVER`.
- **Real token lifecycle.** Short-lived access token plus a database-backed, rotating refresh token. Changing a user's role revokes their refresh tokens and logs them out within seconds.
- **Dispatch planning with enforced rules.** Every dispatch has a planned start and end. A vehicle or driver cannot be booked twice for overlapping times, vehicle, driver and route must belong to the same depot, and an expired licence, insurance or inspection blocks the assignment. The rules run in the server action inside the writing transaction, with advisory locks so two dispatchers cannot book the same resource at the same moment; the dialogs use the same pure functions to disable options and say why.
- **Weekly planning board.** Drivers or vehicles of a depot against the days of a week, in the depot's time zone. Click an empty cell to plan a dispatch with driver (or vehicle) and day already filled in, or click a dispatch to edit it.
- **Depot time zones.** Every depot has its own IANA time zone. "Today" on the dashboards, the dispatch date filter, the rule that a dispatch cannot be started before its planned day and every dispatch date and status-history timestamp are evaluated and shown on the wall clock of the dispatch's depot, so a company with depots in several time zones sees consistent days. Plain calendar dates (insurance, inspection, licence) are shown exactly as entered in every browser time zone. DST and half-hour offsets are handled by small, unit-tested helpers without a date library.
- **Live dispatch updates.** A status change, create or delete shows up on other open screens without a reload, through Server-Sent Events backed by Redis Streams. Tenant and role come from the session only, only identifiers travel over the wire, and the stream closes when a role changes or a demo expires.
- **One generic data grid.** AG Grid is fully encapsulated behind a small `DataGrid` component: filters, sorting, pagination and page size live in the URL and run on the server (Prisma), so every list page is shareable, bookmarkable and secure.
- **One export endpoint.** CSV and PDF export for every list, reusing the grid's own columns and the page's own query, so exports always match what the user sees and can never leak more than the page does.
- **Audit trail.** Every create, update, delete, status change, role change and invitation is recorded in the same database transaction as the change itself, so the log can never disagree with the data. Admins browse it in a filterable, exportable grid with a before/after diff per entry.
- **Tested tenant isolation.** An integration suite of 37 tests runs the real server actions against a separate database and asserts one invariant: nothing in tenant A changes when tenant B acts. 24 attack scenarios (cross-tenant ids on every mutation), read isolation and role checks run on every push.
- **Tested end to end.** Every release runs browser tests (Playwright) against the freshly deployed development site: the live demo flow, role restrictions, page size and URL hardening, depot time zones, live updates across two tabs and an axe-core accessibility scan of the login page and every admin page.
- **Content management without a redeploy.** A platform-admin panel edits, validates, publishes and rolls back translations at runtime, and can machine-translate with a free service.
- **Internationalization.** Turkish and English out of the box, locale-prefixed URLs, languages that can be switched on from the panel.

## Features

### Operations

- Depots (each with its own time zone), vehicles, drivers, routes with ordered stops, and dispatches (full CRUD, pagination, filters).
- Every list has a rows-per-page selector (10, 25, 50 or 100); the choice is part of the URL.
- Dispatches are planned with a start and an end on the wall clock of the vehicle's depot (at most 48 hours). The end is suggested from the route: estimated driving time plus 15 minutes per stop.
- Assignment rules: same depot, no overlapping booking of a vehicle or driver (back to back is fine; only planned and running dispatches occupy them), documents valid through the last day of the dispatch and, when starting, still valid today. A missing insurance or inspection date does not block. Closed or untouched dispatches can always be saved, so older data can still be cancelled.
- Planning board (admin and dispatcher): one depot and one week at a time, rows by driver or by vehicle, with the selection in the URL. Days on which a licence, insurance or inspection has expired are marked and cannot be booked; the board updates live.
- Route detail page with a Leaflet map, total distance (haversine) and an estimated duration.
- Dispatches grid with a depot column and a multi-select depot filter. The date column shows the planned range with a short zone name (for example `GMT+3`) on the wall clock of the dispatch's depot, with the full zone name as a tooltip, and the date-range filter counts days the same way.
- Dispatch status history: every change is recorded and shown as a timeline in the expandable row, in the depot's time zone.
- One-click status advance (planned, in progress, completed) for drivers, dispatchers and admins. Drivers can only move their own dispatches forward, and only start a dispatch from its planned day on (the depot's day, enforced on the server); until then the button is shown as unavailable together with the date. People who may edit dispatches can start early, like the edit form already lets them. Cancelling and reverting stay with managers.
- Live updates: dispatch changes appear within a few seconds on the dispatches grid, today's dispatches on the dashboard and the driver dashboard of other open tabs. Drivers only receive events of their own dispatches.
- Dashboards per role: KPIs, upcoming insurance, inspection and licence renewals with quick edit (days left counted on the record's depot day), today's dispatches (each on its own depot's day).

### Accounts and security

- Credentials login (bcrypt), self-service tenant registration, invitation by email (Resend), forgot and reset password with hashed, single-use, expiring tokens.
- No email enumeration on password reset; refresh tokens revoked on password change.
- Users screen (admin only) with invitations, role changes and a guard against deleting your own account.

### Audit log (admin)

- Append-only record of who changed what and when, for depots, vehicles, drivers, routes (including stops), dispatches (including status changes) and users (invitations, role changes, deletions).
- Each entry stores the actor, the action, a readable record label (plate, name) and a field-level diff (`from` / `to`). Depot, route, vehicle and driver names are stored instead of ids, and entries stay readable after the record or the user is deleted.
- Saving a form without changing anything writes nothing. Sensitive fields (password hashes, tokens) are excluded by a deny-list.
- Server-side filters (action, resource, user, record, date range), sorting and pagination, an expandable before/after panel per row, and CSV/PDF export through the shared export endpoint.

### Translation management (platform admin)

- Edit any text inline or in a dialog, per language, as **drafts**; publish all drafts at once and see the change immediately without a build.
- Add new keys from the panel; they are drafts too and follow the same rules.
- Enable languages from a fixed pool (`tr`, `en`, `de`, `fr`, `es`); a missing text shows its key name so gaps are easy to spot.
- Validation of ICU syntax and placeholders (`{name}`, tags) on save, on import and again at publish time.
- Release history with revert: undoing a release only touches texts that were not changed afterwards.
- JSON import and export, and optional machine translation (Gemini, Cloudflare Workers AI or MyMemory) with an optional automatic fallback to the next configured service.

## Tech stack

| Area          | Choice                                                                                                |
| ------------- | ----------------------------------------------------------------------------------------------------- |
| Framework     | Next.js 15 (App Router), React 19, TypeScript (strict)                                                |
| Data          | PostgreSQL (Neon, pooled connection), Prisma 7 (pg driver adapter)                                    |
| Auth          | Auth.js v5 (credentials, JWT sessions), bcryptjs                                                      |
| UI            | Tailwind CSS v4, shadcn/ui on Base UI primitives, lucide-react, sonner, next-themes                   |
| Data grid     | AG Grid Community v36                                                                                 |
| Maps          | Leaflet and react-leaflet                                                                             |
| i18n          | next-intl                                                                                             |
| Validation    | Zod 4, `@formatjs/icu-messageformat-parser`                                                           |
| Email         | Resend                                                                                                |
| Export        | jsPDF and jspdf-autotable (embedded DejaVu Sans for Turkish characters)                               |
| Live updates  | Server-Sent Events, Upstash Redis Streams                                                             |
| Observability | Sentry                                                                                                |
| Security      | Upstash Redis rate limiting, Content-Security-Policy and security headers, Dependabot                 |
| Tooling       | Vitest, Playwright, axe-core, GitHub Actions, ESLint 9 (flat config), Prettier, Husky and lint-staged |

## Architecture notes

```mermaid
flowchart LR
  B["Browser<br/>AG Grid, Leaflet"] -->|page request| MW["Middleware<br/>locale, session, role guard"]
  MW --> P["Server components<br/>tenant-scoped queries"]
  B -->|server action| A["Server action<br/>authorize, Zod, rate limit"]
  B -->|export| X["GET /api/export/resource<br/>rows only"]
  A -->|"change + audit row<br/>one transaction"| DB[("Neon PostgreSQL<br/>Prisma")]
  P --> DB
  X --> DB
  A -.-> RL["Upstash Redis<br/>rate limits, event streams"]
  B -->|SSE| EV["GET /api/events/dispatches<br/>session check, tenant stream"]
  EV -.-> RL
  A -.-> EM["Resend<br/>email"]
  B -.->|"/monitoring tunnel"| S["Sentry"]
```

### Data grid

Pages never talk to AG Grid directly. They pass `GridColumn<T>[]` (header, raw value, renderer, filter type, optional width) to `DataGrid`, which wires filters, sorting, pagination and page size to the URL. The server turns those URL params into a Prisma `where` / `orderBy` through generic builders, so adding a list page is a query file, a page and a column list. `parsePagination()` accepts only the offered page sizes (10, 25, 50, 100) and caps the page number, so a hand-edited URL can never load a whole table; the export endpoint has its own, separate row limit.

Values from the URL are validated before they reach Prisma (`buildPrismaWhereParams()`, unit and integration tested): unparseable or absurd dates and values outside an enum whitelist are ignored instead of failing the page, multi-value filters are capped, and the end of a timestamp range given as a plain date includes that whole day (`instant` ranges, read as UTC days), so selecting a single day finds that day's records.

The grid writes its filter and sort state back to the URL only when it differs from what the URL already says, and always on top of the latest address (`buildFilterQuery()` and `buildSortQuery()`, pure and unit tested). That keeps a late, asynchronous write from dropping the page size, and the first render of a page causes no navigation at all. A column with a `width` is fixed; the others share the remaining space, optionally with a `minWidth`.

### Exports

`GET /api/export/[resource]` accepts the same URL params as the page and returns rows only; CSV and PDF are produced in the browser from the grid's own columns. A registry maps each resource to a permission and a row fetcher, tenant always comes from the session, and CSV cells are protected against formula injection.

### Access control

`permissions.ts` is the single source of truth (resource and action per role). The middleware, `authorize()` and the UI all read from it. Drivers additionally get a row-level restriction (`driverId`) on every dispatch query.

### Audit log

`writeAudit()` takes the transaction client, so each server action writes the change and its log row in one `$transaction`: either both exist or neither does. Actions read the record first (scoped to the tenant, which also guards against IDOR), compute a diff with the pure, unit-tested `diffRecords()` and skip the log row when nothing changed. `actorEmail` and `resourceLabel` are stored as copies and `actorId` is `SET NULL` on user deletion, so history survives deletions. The `/audit-log` page is ADMIN-only (`auditLog: ["read"]` in `permissions.ts`), checked in the middleware and again on the page, and its query takes a required `tenantId` so a missing tenant can never widen the result.

### Time zones

Time zones belong to depots (`Depot.timezone`, an IANA name such as `Europe/Istanbul`), not to tenants or users: a dispatch leaves a physical depot, so that depot's calendar day is what "today" means. A dispatch uses the depot of its vehicle, which is also the relation that tenant scoping already follows.

The helpers in `src/lib/depot-time.ts` are pure and unit-tested (including 23- and 25-hour DST days and half-hour offsets) and rely on `Intl` only, so there is no date library. `dispatchDayWhere()` reads the tenant's depots, groups them by zone and builds one `OR` branch per zone with that zone's day range; a tenant with a single depot gets a single branch and a tenant without depots matches nothing. Dispatch dates and status-history timestamps are formatted on the depot's wall clock with a short zone name, and the dispatch export uses the same text.

The dispatch date-range filter follows the same rule, so the days it counts are the days the grid shows: a plain date from the filter is read as a calendar day of each depot's own zone (`buildZonedDateRange()`, one `OR` branch per zone), the end day is included as a whole, and a value that already carries a time is used as an exact instant. The tenant's depots are always read with the tenant from the session, and a usable date with no depots matches nothing.

A dispatch can be started from the moment its own calendar day begins in its depot's zone (`getStartWindow()`, pure and unit-tested), so a late start works and an early one does not. The server reads the dispatch (scoped to the tenant and, for drivers, to the driver), applies the rule and then updates with a compare-and-swap on status and date, so a concurrent edit cannot slip past the check. Whoever holds the `dispatches:update` permission is exempt: they can set any status through the edit form anyway, so the rule would protect nothing there. The button mirrors the rule and explains it, but the server is what enforces it.

The zone is validated on the server (IANA pattern plus an `Intl` check), picked in the depot form (new depots start from the browser's zone) and set from the browser when a company registers. Existing depots migrated to `Europe/Istanbul`, and demo tenants use it as well, with their dispatch dates generated relative to that zone so "today" is never empty.

Calendar days are a separate case. Insurance, inspection and licence dates carry no time of day: they are stored as UTC midnight (exactly what a date input produces) and always formatted in UTC (`src/lib/calendar-date.ts`), so the day a user typed is the day every viewer sees, whatever their browser's time zone. The "days left" counters compare that day with the calendar day of the record's depot, computed on the server, so server and browser can never disagree about them.

### Live updates

Dispatch screens refresh themselves through Server-Sent Events. After a server action has committed its transaction, it appends a small event (type, dispatch id, status, driver id) to a per-tenant Redis Stream. Publishing is best effort: a failed publish is logged and never fails the action. `GET /api/events/dispatches` is a Node route handler that takes tenant and role from the session only, reads the tenant's stream with `XREAD` every two seconds and forwards the events. Only the type, the dispatch id and the status reach the browser, which then calls `router.refresh()`, so the data itself still comes through the normal tenant-scoped page queries. Drivers only receive events of their own dispatches, including ones that were just reassigned away from them.

A serverless function cannot hold a connection forever, so the stream closes itself after 270 seconds, below Vercel's 300-second limit, and `EventSource` reconnects with `Last-Event-ID` (the Redis stream id), which replays everything published in between. When the stream opens and every 30 seconds afterwards, a check shared with `/api/auth/validate` (`isSessionUserValid`) compares the role in the token with the database and rejects expired demos; a mismatch ends the stream with a `revoked` event. Each tenant is limited to 20 open streams and each user to 20 connection attempts per minute. The client component (`LiveDispatchUpdates`) closes the stream in hidden tabs, retries with backoff after permanent errors and announces updates through a polite `aria-live` region.

Redis Streams were chosen over Pub/Sub because the REST API cannot subscribe and Pub/Sub keeps no history, which would lose events between reconnects. Postgres `LISTEN/NOTIFY` was ruled out because Neon's pooled connections do not support it and serverless functions cannot keep a dedicated connection open.

### Translations

Messages ship as one flat JSON file (`localizations/translations.json`, `{ locale: { "Namespace.key": "text" } }`). At runtime the app merges published database overrides over that file and caches the result with `unstable_cache` and a tag; publishing calls `revalidateTag`, which is why no build is needed. Overrides can only replace existing keys or add valid new ones, and the flag that unlocks the panel (`isPlatformAdmin`) is read from the database on every action instead of the JWT.

### Database access

Prisma 7 talks to PostgreSQL through the `pg` driver adapter. `createPrismaClient()` (`src/lib/prisma-client.ts`) is the only place that builds a client, so the app, the scripts and the tests share one configuration (pool size, connection timeout). The generated client lives in `src/generated/prisma` and is not committed; `npm install` regenerates it. Connection settings for the CLI (migrations) are in `prisma.config.ts`.

## Live demo

The login page has a **Try the live demo** button. There is no shared account.

- **Isolated per visitor.** Each click creates a new tenant with seeded data (depots, vehicles, drivers,
  routes, dispatches, audit entries) and three users: Admin, Dispatcher and Driver. The banner lets you
  switch roles; the switch is validated on the server and can only reach users of the same demo tenant.
- **Disposable.** Demo tenants expire after 24 hours. An expired demo is rejected by the middleware,
  `authorize()`, session validation and token refresh, and is deleted in dependency order by a cleanup
  that runs after new demos are created, so no cron job is needed.
- **Abuse limits.** 3 demos per IP per hour (Upstash sliding window) and at most 50 active demo tenants.
- **Safe by construction.** Passwords are random and never shown. Demo sign-in uses a server-signed,
  60-second HMAC ticket instead of a password. Invites are simulated (unroutable `@demo.invalid`
  address, no email, no reset token), password reset is refused for demo accounts, the three seeded
  users cannot be edited or deleted, and `isPlatformAdmin` is never set. That is why the translation
  panel is not part of the demo; see the screenshots instead.
- **Tested.** Unit tests cover the ticket and email helpers. Integration tests cover tenant seeding,
  isolation between demos, and cleanup of expired demos. The browser tests drive the demo flow itself.

## Environments & releases

The project follows trunk-based development: short-lived branches, pull requests into `main`,
and **no deployment on merge**. Releases are cut explicitly.

| Environment | Vercel project | Database (Neon)      | How it is deployed                                                                 |
| ----------- | -------------- | -------------------- | ---------------------------------------------------------------------------------- |
| development | `trekker-dev`  | `development` branch | Automatically when a GitHub Release is published                                   |
| test        | `trekker-test` | `staging` branch     | Manually, by running the _Deploy to test / production_ workflow with a release tag |
| production  | `trekker`      | `production` branch  | Same manual workflow, same tag                                                     |

How a release works:

1. A pull request must pass lint, type checks, unit tests, a dependency audit and the
   integration tests (tenant isolation, demo cleanup) before it can be merged.
2. Publishing a GitHub Release runs the full CI again, deploys that tag to development and then
   runs the browser tests against the deployed site.
3. The same tag is promoted to test and then production by running the manual workflow.
   Rolling back means deploying an older tag the same way.

Each environment is a separate Vercel project with its own database and secrets, and is built on
Vercel from the tagged commit. The deploy workflow only accepts published release tags.
Database migrations are applied during each deploy, so they are written to be backward compatible
(add first, remove later). The depot time zone column, for example, was added with a default value,
so the previous release kept working against the migrated database.

## Testing

| Layer             | Tooling                             | What it covers                                                                                                                                                                                                                                                                                                                                                  |
| ----------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Static checks     | ESLint, `tsc --noEmit`, `npm audit` | Lint, strict types, critical dependency advisories                                                                                                                                                                                                                                                                                                              |
| Unit tests        | Vitest                              | Pure logic such as the demo ticket, email helpers, audit diffs, live event filtering, time zone and day-range helpers (DST included), the dispatch start rule, schedule parsing and assignment rules, planning week arithmetic, zoned date ranges, calendar dates, pagination, URL filter parsing, the grid's URL sync and column sizing                        |
| Integration tests | Vitest + real PostgreSQL (Neon)     | Tenant isolation (cross-tenant ids on every mutation), depot time zone validation, date filters against real rows (including dispatch days in different depot zones), planned times and assignment rules (including two simultaneous bookings), the dispatch start rule per role, demo seeding/cleanup, session validity and access control of the event stream |
| End-to-end tests  | Playwright (Chromium)               | The live demo flow, page size and URL hardening, depot time zones and live updates across tabs against a deployed environment                                                                                                                                                                                                                                   |
| Accessibility     | axe-core (WCAG 2.0/2.1 A and AA)    | Login and admin pages; critical and serious violations fail the run                                                                                                                                                                                                                                                                                             |

### Pipeline order

`GitHub Release → checks → integration → deploy to development → E2E against the deployed site`

E2E runs **after** the deploy and targets the real development URL, so it verifies what users
actually get rather than a local build. Test and production deploys stay manual.

### Integration tests on a shared database

All integration jobs use one Neon branch. Each CI run creates its own PostgreSQL schema
(`ci_<run id>_<attempt>`), migrates into it and drops it afterwards, so runs execute in parallel
without queueing and without touching each other. The schema name travels in the `?schema=` part of
the connection URL: migrations read it from there, and `createPrismaClient()` passes it to the driver
adapter, which does not read that parameter itself.

### End-to-end flow

The suite starts a disposable demo tenant exactly like a visitor and checks:

- the demo banner and role switcher
- creating a vehicle, and rejecting a duplicate plate within the same tenant
- listing the vehicle through the plate filter, editing it and deleting it
- the planning board opening a prefilled dispatch form from a cell
- role restrictions: a dispatcher cannot open the users page, a driver only keeps dispatches
- the rows-per-page selector (the URL follows it, an oversized `pageSize` falls back to 10) and hand-edited filter parameters (invalid dates, unknown statuses, a depot of another tenant) that must not break the page or leak rows
- changing a depot's time zone and seeing its dispatch dates follow it
- a status change made in one tab appears in a second tab without a reload
- no critical or serious accessibility violations on the dashboard, vehicles, dispatches, planning, users
  and audit log pages

Failures upload a Playwright report with traces and screenshots as a workflow artifact.
Retries are disabled on purpose: every run consumes one demo from the per-IP rate limit.

### Running the browser tests

```bash
# against a deployed environment (recommended)
E2E_BASE_URL=https://trekker-dev.vercel.app npm run e2e

# locally (starts `npm run dev` itself; needs a working .env)
npm run e2e
```

`npm run e2e:report` opens the last HTML report. In PowerShell: `$env:E2E_BASE_URL="..."; npm run e2e`.
The first visit to every page is slow on the development server, so deployed environments are the
reliable target.

## Security

- **Tenant isolation.** Every query and mutation is scoped by `tenantId` from the session, never from the client. Records are read tenant-scoped before they are changed (IDOR guard), and vehicle plates are unique per tenant (`@@unique([tenantId, plate])`), so one company can never see or block another's data.
- **Integration tests against a real database.** `tests/tenant-isolation.itest.ts` (37 tests) calls the real server actions on a dedicated Neon branch with a mocked session. Guards make sure a test cannot pass vacuously (for example by failing validation instead of reaching the tenant check, which also caught a form change that no longer passed validation). Run them with `npm run test:integration`.
- **Rate limiting.** Sliding-window limits (Upstash Redis) on login (per account and IP), forgot password, registration and password reset. They run inside `authorize()`, so the raw `/api/auth` endpoint is covered too. If Redis is unreachable the limiter fails open, so an outage cannot lock everyone out.
- **Live stream access.** The event stream authenticates from the session only, rejects expired demos and roles without read access to dispatches, re-checks the role and the demo expiry against the database every 30 seconds, filters events per driver on the server and caps concurrent streams per tenant. The event payload contains identifiers only.
- **Bounded and validated queries.** Page size accepts only 10, 25, 50 or 100 and page numbers are capped, so no single request can load a whole table. Filter values from the URL are validated before they reach the database (invalid dates, absurd years and values outside an enum whitelist are ignored, multi-value filters are capped), and the dispatch depot and date filters are always combined with the tenant condition.
- **Rules enforced where the data changes.** The start rule for dispatches lives in the server action, not only in the button, and the status update is a compare-and-swap on status and date, so a stale or hand-crafted request cannot get around it. Assignment rules are checked the same way, and the overlap check holds per-vehicle and per-driver advisory locks until the transaction ends.
- **Authentication hardening.** Constant-time-ish login (a dummy bcrypt comparison for unknown emails), normalised emails, bounded input lengths, no email enumeration, hashed single-use tokens, refresh token rotation and revocation.
- **Headers and CSP.** `Content-Security-Policy` (no third-party scripts, no framing, restricted `connect-src` and `img-src`), `Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` and `Permissions-Policy`. Map marker icons are self-hosted so the only external origin is the OpenStreetMap tile server.
- **Error reporting without leaks.** Sentry is configured not to collect request bodies or user info, because form posts contain passwords.
- **Supply chain.** CI runs `npm audit` (failing on critical), Dependabot opens weekly grouped updates, install scripts are allow-listed, and workflows do not persist git credentials.
- **Known gaps.** The CSP still allows `'unsafe-inline'` scripts and styles (Next.js inline payload, AG Grid runtime styles); a nonce-based policy is on the roadmap. Registration does not verify email addresses yet.

## Getting started

Requirements: Node.js 22.12 or newer and a PostgreSQL database (a free Neon project works).

```bash
git clone https://github.com/dogukanacet/trekker.git
cd trekker
npm install            # also generates the Prisma client (postinstall)
cp .env.example .env   # then fill in the values below
npx prisma migrate dev
npm run dev
```

Open http://localhost:3000, register a company at `/register` (this creates a tenant, a depot and an `ADMIN` user), then explore.

After changing `prisma/schema.prisma`, run `npx prisma migrate dev` and then `npx prisma generate`: since Prisma 7, `migrate dev` no longer regenerates the client.

### Environment variables

| Variable                                             | Required  | Purpose                                                                                                    |
| ---------------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                       | yes       | PostgreSQL connection string (use the pooled one on Neon)                                                  |
| `AUTH_SECRET`                                        | yes       | Auth.js secret (`npx auth secret`)                                                                         |
| `AUTH_URL`                                           | yes       | Base URL of the app, also used in email links                                                              |
| `ACCESS_TOKEN_EXPIRE_MS`                             | yes       | Access token lifetime (for example `1800000`)                                                              |
| `REFRESH_TOKEN_EXPIRE_MS`                            | yes       | Refresh token lifetime                                                                                     |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | no        | Rate limiting and live dispatch updates (without them limits are skipped and the event stream answers 503) |
| `RESEND_API_KEY`                                     | for email | Invitation and password reset emails                                                                       |
| `GEMINI_API_KEY`, `GEMINI_MODEL`                     | no        | Machine translation with Gemini                                                                            |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`      | no        | Machine translation with Cloudflare Workers AI                                                             |
| `MYMEMORY_EMAIL`                                     | no        | Raises the MyMemory free daily limit                                                                       |
| `TRANSLATION_PROVIDER`                               | no        | Force `gemini`, `cloudflare` or `mymemory` as the default                                                  |

Sentry variables are only needed if you want error reporting.

### Becoming a platform admin

The translation panel is not reachable through any role. Set the flag yourself, for example in Prisma Studio (`npx prisma studio`): `User.isPlatformAdmin = true`. It is intentionally not editable from the UI.

### Running the integration tests

Create a separate database (a Neon branch works), put `DATABASE_URL="..."` and `INTEGRATION_TEST_DB=1` in `.env.test`, then run `npm run test:db:migrate` followed by `npm run test:integration`. The setup refuses to run without the flag, so the suite can never touch a real database by accident. CI does the same with a repository secret, in a schema of its own per run (see Testing).

`tests/dispatch-events.itest.ts` checks event isolation, cursor resumption and the connection cap against a real Upstash database. It is skipped unless `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are set in the shell (not in `.env.test`, where they would switch rate limiting on for every other test), so CI does not run it.

### Demo data

`npm run mock:seed` adds realistic depots, vehicles, drivers, routes, dispatches (with consistent status history) and expiring documents to an existing tenant. Passwords of the generated dispatcher and driver accounts are printed once in the terminal. `npm run mock:clean` removes only what the script created.

```bash
npm run mock:seed -- --email you@example.com
```

## Scripts

| Script                                            | What it does                                                                                   |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `npm run dev` / `build` / `start`                 | Next.js development, production build (runs `prisma generate` and `migrate deploy`) and server |
| `npm test`                                        | Unit tests (Vitest)                                                                            |
| `npm run test:integration`                        | Tenant isolation tests against a dedicated test database (`.env.test`, see below)              |
| `npm run e2e` / `e2e:report`                      | Playwright browser tests (set `E2E_BASE_URL` for a deployed site) and the HTML report          |
| `npm run lint` / `format`                         | ESLint and Prettier                                                                            |
| `npm run mock:seed` / `mock:clean` / `mock:reset` | Demo data                                                                                      |
| `npm run i18n:merge`                              | One-off helper that merged the old per-locale JSON files into one                              |

## Project structure

```
src/
  app/[locale]/(auth)/        login, register, password flows
  app/[locale]/(dashboard)/   dashboard and one folder per resource
                              (query.ts, page.tsx, Grid, actions.ts, dialogs)
  app/[locale]/(dashboard)/translations/   translation panel
  app/[locale]/(dashboard)/audit-log/      audit log grid, query and diff panel
  app/api/                    auth, export, events (SSE)
  components/data-grid/       the AG Grid wrapper (pagination, page size and URL sync included)
  components/data-grid/query-params.ts     grid state to URL query, only when it changed (pure, tested)
  components/live-dispatch-updates.tsx     client side of the live updates
  components/timezone-select.tsx           time zone picker used by the depot forms
  generated/prisma/           generated Prisma client (not committed)
  lib/                        auth, permissions, export, query builders
  lib/build-prisma-where.ts   URL filter params to a Prisma where, with validation (pure, tested)
  lib/pagination.ts           page and page size parsing (allowed sizes only)
  lib/depot-time.ts           time zone validation, day ranges and formatting (pure, tested)
  lib/zoned-date-range.ts     plain dates from a filter as days of one time zone (pure, tested)
  lib/calendar-date.ts        calendar-day formatting and day counting in UTC (pure, tested)
  lib/dispatch-day.ts         tenant-scoped "today" and "upcoming" dispatch filters per depot zone
  lib/dispatch-start.ts       from when a dispatch may be started, in its depot's zone (pure, tested)
  lib/prisma-client.ts        the one place that builds a Prisma client (pg adapter)
  lib/session-validity.ts     session check shared by /api/auth/validate and the event stream
  lib/realtime/               dispatch event publisher and reader (Redis Streams)
  lib/translations/           catalog, validation, import/export, providers
  lib/audit/                  diffRecords (pure, tested) and writeAudit (transaction-aware)
  i18n/                       routing, request config, message loading
localizations/translations.json
tests/                       integration tests (tenant isolation, date filters, start rule, session validity, event stream)
e2e/                         Playwright specs and the accessibility helper
.github/                     CI, release, deploy and E2E workflows, Dependabot
prisma/schema.prisma
prisma.config.ts             Prisma CLI configuration (connection URL, migrations path)
scripts/mock-data.ts
```

## Known limitations and decisions

- **Time zones are per depot, with a few exceptions.** A dispatch takes the time zone of its vehicle's depot, even if its driver or route belong to another depot. The other timestamp filters (the creation date of routes, the audit log) read plain dates as UTC days, and so do the dates those grids show, in the viewer's browser zone. Calendar-day fields (insurance, inspection, licence) are shown as stored in every time zone, and their renewal counters use the record's depot day. There is no tenant-level default zone yet: the depot form starts from the browser's zone.
- **The start rule is day-based.** A dispatch opens at the beginning of its planned day, not at a planned hour. A manager's early start is recorded like any other status change, without a separate marker in the audit log.
- **Export is capped at 5,000 rows** and silently truncated beyond that.
- **Translation panel scope.** A key added from the panel only appears where the code references it. Languages outside the fixed pool need a deploy. Machine translations are drafts of unknown quality, so they are never published automatically.
- **Audit log scope.** Only changes made through the app's server actions are recorded: data written by `mock:seed` is not, sign-in events are not logged yet, and there is no retention policy (the table only grows). Translation changes keep their own release history instead of being duplicated here.
- **Browser test scope.** E2E covers the demo flow, vehicle create, list, edit and delete, role restrictions, the page size selector, hand-edited filter parameters, a depot time zone change, live updates across two tabs and one accessibility scan per page. The scan runs in the light theme on rendered pages only (open dialogs and filter popups are not scanned), excludes the Leaflet map and blocks the live event stream while it runs. The other resources' CRUD flows are not covered yet.
- **Live updates are near real time, not instant.** The server polls the Redis Stream every two seconds, so a change shows up after two to three seconds. Each open tab costs one Upstash command per poll; push-based delivery would reduce that.
- **A stream lives about 4.5 minutes.** The browser reconnects by itself and missed events are replayed from Redis, which keeps the last 500 events per tenant and expires them 48 hours after the last event. A tab that was hidden or offline for longer refreshes once when it reconnects.
- **Publishing is best effort.** If Redis is unreachable when an action commits, the change is saved but other tabs only see it after their next navigation or refresh. Without Redis configured the stream answers 503 and the pages simply do not update themselves.
- **Only dispatches are live.** Other resources (vehicles, routes, users) still need a reload to show changes made elsewhere.
- **Tenant isolation is enforced in application code.** It is covered by integration tests, but PostgreSQL row-level security is not used.
- **Email sender.** Until a domain is verified in Resend, mail can only be delivered to the account owner's address.

## Roadmap

- A tenant-level default time zone once a settings screen exists.
- Deactivating users instead of deleting them.
- Sign-in events and a retention policy for the audit log.
- Scheduled reports (needs the export columns on the server).
- Nonce-based CSP, email verification on registration.
- Push-based live updates (instead of polling) and live updates for the other resources.
- More browser tests: remaining CRUD flows, dialogs in the accessibility scan, dark theme.
