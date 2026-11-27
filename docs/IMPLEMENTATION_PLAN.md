# FinPilot — Implementation Plan

Living checklist. `[x]` = implemented and tested, `[~]` = partial, `[ ]` = not started.

## 0. Starting point and constraints

- The working folder was empty (no git repo, no existing code). No existing GitHub repo named FinPilot was found, so the project starts from a fresh Vite + React + TypeScript scaffold.
- Supabase CLI is not installed locally. Migrations are plain SQL in `supabase/migrations/` and can be applied through the Supabase dashboard SQL editor, the Supabase CLI (`supabase db push`), or the Supabase MCP server.
- GitHub Pages is static hosting: there is no server process. All privileged logic lives in Postgres (constraints, RLS, triggers). Background push notifications while the app is closed are **not** possible on GitHub Pages alone (see §M).
- Free tier only: Supabase free plan, GitHub Pages, GitHub Actions. No paid APIs. Exchange rates are manual by default (HNL is not published by the ECB, so a free ECB-based feed cannot cover it).
- No personal financial data is committed. Real figures are entered via the onboarding wizard into the user's own Supabase project. Committed fixtures and demo data are fictional.
- **Local demo mode**: when `VITE_SUPABASE_URL` is not set, the app runs against a browser-only `localStorage` store with fictional data, so it can be developed and tested without a backend. Production builds for GitHub Pages must set Supabase env vars; demo mode is clearly labelled and never syncs.

## Architecture decisions

| Concern | Decision | Why |
|---|---|---|
| Money | Integer minor units (`bigint` in Postgres, `number` safe-integer in TS). FX rates as decimal strings, converted with `BigInt` math and half-up rounding. | No floating-point drift in totals. |
| Account balances | Signed: assets positive, credit card balance negative (a liability). Balance = opening balance + Σ transaction effects. | One rule for every account type, so a liability can't be subtracted twice. |
| Transaction kinds | `income`, `expense`, `transfer`, `refund`, `adjustment`, `debt_repayment`. A card purchase is an `expense` on a credit-card account. A card payment is a `transfer` bank → card. A cash withdrawal is a `transfer` bank → cash. | Card payments and transfers can't be reported as expenses. |
| Debt repayment | `debt_repayment` with `principal_minor` + `interest_minor` = amount. Only interest counts as an expense. | Keeps principal and interest separate. |
| Recurring duplicates | `transactions (recurring_id, occurrence_date)` unique index. | Marking a bill paid twice is rejected by the database. |
| Audit trail | Postgres triggers write `audit_logs` on insert/update/delete of accounts, transactions, debts, credit cards. Users can read but not write audit logs. | Tamper-resistant from the client. |
| Routing | `BrowserRouter` with `basename = import.meta.env.BASE_URL`; build copies `index.html` → `404.html`. | Deep links and refreshes work on GitHub Pages. |
| Auth | Supabase email + password and magic link, PKCE flow, session auto-refresh. | Free, secure, works on static hosting. |
| Server state | TanStack Query on top of a `DataStore` interface (Supabase or local). | Consistent loading/error states, caching, invalidation. |
| i18n | Typed dictionaries (`en`, `es` must have identical keys, checked by the compiler). | Missing translations fail the build. |

## Phase 1 — Foundation

- [x] Project scaffold: Vite, React 19, TypeScript strict (`noUncheckedIndexedAccess`), Tailwind v4, shadcn/ui, Vitest
- [x] Money library (minor units, locale-aware parsing, formatting, exact FX conversion) + tests
- [x] Ledger rules (transaction effects, balances, income/expense classification, card liability, refunds, principal vs interest) + tests
- [x] Recurrence engine (once/weekly/biweekly/monthly/quarterly/yearly, month-end rule, weekend + holiday adjustment) + tests
- [x] Financial summary (liquidity, accessible vs excluded, card reserve, committed, buffer, available-to-spend, net position, warnings) + tests, including the "card due 20th, salary 21st" scenario
- [x] Database schema for **all** modules (23 tables), constraints, indexes, timestamps, RLS, audit triggers, private storage bucket, `delete_my_account()`
- [x] Database tests in PGlite: RLS isolation, anon lockout, storage folder isolation, composite-FK ownership, duplicate recurring payment, transfer/debt/FX constraints, deletion cascade
- [x] Data layer: `DataStore` interface, Supabase implementation (paginated), local demo implementation
- [x] Authentication: password sign-in/up, magic link, sign-out, protected routes, onboarding gate
- [x] App shell: desktop sidebar, mobile bottom nav + quick add, light/dark, English/Spanish
- [x] Onboarding wizard: preferences, accounts (incl. credit card details), income, recurring bills, exchange rates, review. Nothing pre-filled.
- [x] Accounts: create, edit, archive/restore, reconcile (adjustment, audited), audit history, credit-card settings, utilisation only with a limit
- [x] Transactions: expense, income, transfer, card payment, refund (linked, marks original refunded), adjustments; multi-currency with stored rate and settled amount; search; filters; CSV export/import
- [x] Recurring income/bills page with "mark paid/received" (prefilled, duplicate-safe)
- [x] Overview: available-to-spend breakdown, net position, liquidity, card owed + next due, month-to-date, upcoming 30 days, alerts
- [x] Settings: preferences, manual exchange rates, JSON backup, account deletion
- [~] GitHub Actions workflow written (typecheck, lint, test, build, Pages deploy). Not run yet: no GitHub repository exists.
- [x] README, `.env.example`, PWA manifest and icons

Supported in schema/ledger, UI arrives later: debt repayments (Phase 2 debt manager), credit-card statements (Phase 2), receipts (Phase 4).

### Phase 1 verification (2026-11-27)

- `npm test`: 88 tests passing (money, rates, ledger, recurrence, summary, CSV, database/RLS).
- `npm run typecheck`, `npm run lint` (warnings only: fast-refresh hints), `npm run build`: passing.
- Manually checked in the browser (demo mode, fictional data): overview figures match hand calculations; a card payment moves bank → card without changing expenses or available-to-spend; marking a recurring salary as received removes that occurrence only; credit card created in onboarding stores a negative opening balance with linked card details; mobile layout, dark mode and Spanish formatting.
- Not yet verified against a live Supabase project (none configured).

## Phase 2 — Financial management

- [ ] Full dashboard with charts (income vs expense, categories, cash-flow, debt)
- [ ] Budget planner (monthly/weekly, rollover, templates, 75/90/100% warnings)
- [ ] Credit card manager (statements, reconciliation, reserved cash, payment-before-salary warning)
- [ ] Subscription manager (statuses, pause/cancel savings, reactivation reminders)
- [ ] Debt manager (installments, extra payments, auto-recalculation, never auto-mark paid)
- [ ] Financial calendar (month/week views, projected daily balance)
- [ ] Onboarding steps for recurring expenses, university expenses, debts

## Phase 3 — Planning

- [ ] Forecasting engine (daily + monthly, ≥12 months, actual vs projected, warnings)
- [ ] Savings goals (contributions as reservations, never as expenses)
- [ ] Decision simulator (never mutates real data unless applied)
- [ ] Decision journal (expected vs actual)

## Phase 4 — Additional functionality

- [ ] German Tax Center (tax years, records, document checklist, Sonderausgaben vs Werbungskosten, configurable limits with source, CSV + printable summary, ELSTER links)
- [ ] Reminders (in-app, ICS export, optional browser notifications with permission)
- [ ] Analytics (date range, account/currency filters)
- [ ] Receipt attachments (private bucket + signed URLs)
- [ ] PWA (manifest, offline shell)

## Phase 5 — Quality and deployment

- [ ] Security review (RLS isolation test against a real Supabase project)
- [ ] Accessibility review
- [ ] Responsive review on phone + Mac
- [ ] First GitHub Pages deployment

## Known limitations (kept up to date)

- Background notifications while the app is closed are not possible on GitHub Pages alone. Phase 4 adds ICS export so reminders live in the user's calendar app.
- `vite-plugin-pwa` pulls in `workbox-build`, which has moderate `npm audit` advisories in `glob`/`minimatch`. These are build-time only and are not shipped to the browser.
- RLS isolation is tested in PGlite with an emulation of Supabase's `auth`/`storage` schemas and roles. A smoke test against a live Supabase project is still needed (Phase 5).
- The main JS chunk is ~690 kB (216 kB gzipped), mostly supabase-js, Radix and Zod. Routes are lazy-loaded.
