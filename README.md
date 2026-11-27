# FinPilot — Personal Finance OS

A private, multi-currency personal finance app for a student in Germany: accounts, credit-card accounting that never double-counts, recurring income and bills, and a clear "available to spend" figure. Later phases add budgets, debts, forecasting, a decision simulator and a German tax organiser.

> **Status:** Phase 1 (foundation) is complete. See [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md) for the checklist and known limitations.

## Architecture

| Layer | Choice |
|---|---|
| UI | React 19, TypeScript (strict), Vite, Tailwind CSS v4, shadcn/ui, Lucide |
| Forms | React Hook Form + Zod |
| Server state | TanStack Query over a `DataStore` interface |
| Backend | Supabase Postgres + Auth (free tier), Row Level Security on every table |
| Hosting | GitHub Pages (static) via GitHub Actions, installable PWA |
| Tests | Vitest; database tests run the real migrations in PGlite (Postgres in WASM) |

```
src/
  app/            providers, auth, theme, router, quick-add dialog
  components/     ui (shadcn), layout (shell, nav), shared states, form fields
  features/       accounts, transactions, recurring, dashboard, onboarding, settings, auth
  hooks/          data hooks (TanStack Query), useFinance (derived balances & summary)
  lib/
    money/        integer minor units, parsing, formatting, exact FX conversion
    currency/     exchange-rate lookup
    finance/      ledger rules, recurrence engine, schedule, financial summary
    supabase/     client
  services/data/  DataStore interface, Supabase store, local demo store, demo seed
  i18n/           English + Spanish (compiler-checked to have the same keys)
  types/          database row types
supabase/migrations/  schema, RLS, triggers, storage, account deletion
```

### Accounting model (the important part)

- Money is stored as **integers in minor units** (`bigint` in Postgres). Exchange rates are decimal strings converted with `BigInt` maths and half-up rounding.
- Every account has a **signed balance in its own currency**: assets positive, credit-card debt negative.
- Transaction kinds: `income`, `expense`, `transfer`, `refund`, `adjustment`, `debt_repayment`.
  - A **card purchase** is an `expense` on the card account. It counts as spending on the purchase date and increases the liability.
  - A **card payment** is a `transfer` bank → card. It is never an expense.
  - A **cash withdrawal** is a `transfer` bank → cash.
  - A **debt repayment** splits into principal (not an expense) and interest (an expense). The database enforces `principal + interest = amount`.
- **Recurring items** are plans. "Mark paid" creates a real transaction linked by `(recurring_id, occurrence_date)`, which the database keeps unique, so a bill cannot be recorded twice.
- **Available to spend** = spendable balances − full card balance − bills due before the next reliable income − savings reservations − cash buffer. Each obligation is counted exactly once. Foreign-currency accounts are excluded unless you enable them.

## Local development

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit + database tests
npm run typecheck
npm run build
```

Without Supabase variables the app starts in **demo mode**. Data is kept in `localStorage` in that browser only, and you can load fictional sample data. This is for development and evaluation; real use needs Supabase.

## Supabase setup (free tier)

1. Create a project at [supabase.com](https://supabase.com). Choose an EU region (e.g. Frankfurt) for data residency.
2. Apply the migrations in `supabase/migrations/` **in filename order**. Use either:
   - **Dashboard:** SQL Editor → paste each file → Run, or
   - **CLI:** `supabase link --project-ref <ref>` then `supabase db push`.
3. **Authentication → URL configuration**:
   - Site URL: `https://<github-user>.github.io/<repo>/`
   - Redirect URLs: add the site URL and `http://localhost:5173/`
4. **Authentication → Providers → Email**: keep "Confirm email" on. Consider raising the minimum password length to 10.
5. Copy **Project URL** and the **anon / publishable key** (Project Settings → API).

### Environment variables

Copy `.env.example` to `.env.local` (git-ignored):

```
VITE_SUPABASE_URL=https://<ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key>
```

Only the **anon** key belongs in the frontend; RLS protects the data. **Never** put the `service_role` key in any `VITE_` variable or commit it anywhere.

## Deploying to GitHub Pages

1. Push to a GitHub repository (the default branch must be `main`).
2. **Settings → Pages → Source:** GitHub Actions.
3. **Settings → Secrets and variables → Actions → Variables**: add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. Push to `main`. The workflow typechecks, lints, runs all tests (including the database tests), builds with `VITE_BASE_PATH=/<repo>/`, and deploys.

Deep links and page refreshes work because the build copies `index.html` to `404.html`, and the router uses the repository base path.

## Reminders and notifications: limitations

GitHub Pages is static hosting. FinPilot **cannot send notifications while the app is closed**, and service-worker background timers are not reliable on iOS or Android. The planned approach (Phase 4):

- In-app alerts every time you open the app.
- Downloadable **ICS calendar events**, so your phone's calendar does the reminding.
- Optional browser notifications only while the app is open, and only with your permission.

Reliable server-side reminders would need a scheduled backend job (e.g. Supabase Edge Functions + cron, available on the free tier with limits). That is not part of the initial version.

## Security

- Authentication is required for all financial data. Sessions use PKCE, auto-refresh, and are cleared from the query cache on sign-out.
- RLS is enabled on **every** user-owned table with owner-only policies. The anonymous role has no table access.
- Cross-table references use **composite foreign keys `(id, user_id)`**, so a row can never point to another user's record. (Plain FK checks bypass RLS.)
- Audit logs are written by database triggers. Users can read their own but cannot insert or change them.
- Private `documents` storage bucket with per-user folder policies. Files will be served only via short-lived signed URLs.
- No bank credentials, no scraping, no automated payments. The app never moves real money.
- Inputs are validated in the UI (Zod) and in the database (CHECK constraints and triggers).
- The app never logs request payloads. CSV exports neutralise spreadsheet formula injection.
- The repository contains only code and **fictional** demo/test data. Real figures are entered through the onboarding wizard into your own Supabase project.

The database tests (`src/tests/db/schema.test.ts`) prove user isolation by running the migrations in PGlite with two users. They check that neither user can read, change, delete, or reference the other's rows.

## Backup, export and deletion

- **Settings → Download full backup (JSON):** every table plus the audit history.
- **Transactions → Export CSV:** filtered transactions with exact decimal amounts. CSV import accepts the same columns.
- **Settings → Delete account:** removes stored documents, then deletes the auth user. The database cascades to every owned row.
- Supabase free projects pause after a period of inactivity and have no point-in-time recovery. Download a JSON backup regularly.

## Licence

Private project. All rights reserved unless a licence file is added.
