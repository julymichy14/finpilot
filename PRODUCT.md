# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

One person: an international university student living in Germany, managing their own money. Private tool, single user. No marketing audience and no strangers to onboard beyond first setup.

The user lives across currencies (EUR day-to-day, USD subscriptions, HNL savings at home), pays with a credit card to build credit history, receives a part-time salary and family support, repays a personal loan, and files German tax returns as a student.

## Product Purpose

Answer, at any moment and honestly, "how much can I actually spend right now, and what is coming?" Then help plan months ahead (debts, semester costs, subscriptions, taxes) without double-counting anything.

Success: the user trusts the number on screen more than their banking app, because FinPilot accounts for the card balance, upcoming bills before the next income, the cash buffer and foreign money they can't use here.

## Positioning

A personal accounting OS built around one student's real cash flow, not a generic budgeting app. Its distinct mechanism is strict accounting correctness: card purchases count once on the purchase date and card payments are transfers. Recurring bills can't be recorded twice. Every currency is stored exactly. "Available to spend" is derived and shown step by step.

## Operating Context

- Used equally on a phone (quick entries, "can I afford this?" checks, marking bills paid) and on a Mac (reconciling, planning, budgets, taxes).
- Opened frequently for a few seconds at a time, plus longer weekly and monthly review sessions.
- Runs as a web app/PWA on GitHub Pages with Supabase; no bank connection. Balances are entered and reconciled by hand.
- Bilingual: English and Spanish. Reporting currency EUR; numbers formatted per locale.

## Capabilities and Constraints

- Phase 1 shipped: auth, onboarding wizard, accounts (bank, cash, card, savings, foreign currency), transactions (all kinds, multi-currency, CSV), recurring income/bills, overview with available-to-spend breakdown, settings, backup, account deletion.
- Planned: budgets, credit-card statements, subscriptions, debts, calendar, forecasting, simulator, decision journal, savings goals, German tax centre, reminders, analytics (see docs/IMPLEMENTATION_PLAN.md).
- Financial figures must always be exact and clearly labelled as actual vs projected. Hypothetical money (tax refunds, simulations) never mixes with real balances.
- No background notifications while closed (static hosting).
- Stack: React, TypeScript, Vite, Tailwind CSS v4, shadcn/ui, Recharts, Supabase.

## Brand Commitments

- Name: FinPilot.
- Voice: calm and direct, like a sharp friend who is good with money. Plain words and honest numbers. No lecturing, no cheerleading, no guilt.

## Evidence on Hand

Only fictional demo data exists in the repository (`src/services/data/demoSeed.ts`). Real figures live only in the user's Supabase project. Never put real figures, creditor names or subscription names into code, docs or screenshots.

## Product Principles

1. The honest number first: the spendable amount and what reduces it are the top of every overview.
2. Count once: every euro appears in exactly one place; the interface makes transfers and liabilities visibly different from spending.
3. Fast on the phone, deep on the Mac: capture in seconds, analyse when sitting down.
4. Actual and projected never blur.
5. Calm, not alarming: warnings are specific and actionable, never shaming.

## Accessibility & Inclusion

WCAG AA contrast in light and dark. Full keyboard use on desktop. Comfortable touch targets on mobile. Respect reduced motion. Bilingual EN/ES with locale-correct number and date formatting.
