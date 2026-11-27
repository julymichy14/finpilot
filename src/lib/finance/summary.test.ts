import { describe, expect, it } from 'vitest'
import { createRateLookup } from '@/lib/currency/rates'
import { bank, card, cash, foreign, recurring } from '@/tests/fixtures/demo'
import { computeBalances } from './ledger'
import { expandRecurring, nextCardDueDate, occurrenceKey, toCommitments, toIncomeEvents } from './schedule'
import { summarize } from './summary'

const lookup = createRateLookup([{ base_currency: 'USD', quote_currency: 'EUR', rate: '0.9', rate_date: '2030-01-01' }])
const accounts = [bank, cash, card, foreign]
const accountsById = new Map(accounts.map((a) => [a.id, a]))

function baseSummary(extra: Partial<Parameters<typeof summarize>[0]> = {}) {
  return summarize({
    today: '2030-01-15',
    reporting: 'EUR',
    accounts,
    balances: computeBalances(accounts, []),
    lookup,
    cashBuffer: 50_000,
    countForeignInAvailable: false,
    ...extra,
  })
}

describe('summary', () => {
  it('separates liquidity, card reserve, buffer and available-to-spend', () => {
    const s = baseSummary()
    expect(s.liquidity).toBe(100_000 + 5_000 + 18_000) // USD 200 -> EUR 180 counted in liquidity
    expect(s.accessibleLiquidity).toBe(105_000) // foreign account excluded by default
    expect(s.excludedLiquidity).toBe(18_000)
    expect(s.cardReserve).toBe(30_000)
    expect(s.availableToSpend).toBe(105_000 - 30_000 - 50_000)
    expect(s.netPosition).toBe(123_000 - 30_000)
  })

  it('counts foreign balances when explicitly enabled', () => {
    expect(baseSummary({ countForeignInAvailable: true }).accessibleLiquidity).toBe(123_000)
  })

  it('never subtracts the card liability twice (card payment commitments are ignored)', () => {
    const s = baseSummary({
      commitments: [{ label: 'Card statement', date: '2030-01-20', amount: 30_000, paidFrom: 'cash', kind: 'card_payment' }],
    })
    expect(s.availableToSpend).toBe(105_000 - 30_000 - 50_000)
  })

  it('scenario: card statement due on the 20th, salary on the 21st', () => {
    const income = recurring({ id: 'salary', kind: 'income', name: 'Salary', amount_minor: 80_000, day_of_month: 21 })
    const rent = recurring({ id: 'rent', kind: 'expense', name: 'Rent', amount_minor: 60_000, day_of_month: 30 })
    const events = expandRecurring({
      recurring: [income, rent], accountsById, realizedKeys: new Set(), from: '2030-01-15', to: '2030-02-28', reporting: 'EUR', lookup,
    })
    const due = nextCardDueDate({ next_payment_date: null, payment_day: 20 }, '2030-01-15')
    expect(due).toBe('2030-01-20')
    const s = baseSummary({ incomes: toIncomeEvents(events), commitments: toCommitments(events), cardDues: [{ accountId: 'acc-card', dueDate: due }] })
    expect(s.nextIncome?.date).toBe('2030-01-21')
    // Rent on the 30th is after the salary, so it is not committed against today's cash.
    expect(s.committedBeforeIncome).toBe(0)
    expect(s.warnings).toContainEqual({ type: 'card_due_before_income', accountId: 'acc-card', dueDate: '2030-01-20', incomeDate: '2030-01-21' })
  })

  it('flags an unfunded card payment and a negative available amount', () => {
    const lowBank = { ...bank, opening_balance_minor: 10_000 }
    const accs = [lowBank, card]
    const s = summarize({
      today: '2030-01-15', reporting: 'EUR', accounts: accs, balances: computeBalances(accs, []), lookup,
      cashBuffer: 50_000, countForeignInAvailable: false,
    })
    expect(s.warnings.map((w) => w.type)).toEqual(expect.arrayContaining(['card_unfunded', 'below_buffer', 'negative_available']))
    expect(s.availableToSpend).toBe(10_000 - 30_000 - 50_000)
  })

  it('a bill already paid (linked transaction) is not counted again', () => {
    const phone = recurring({ id: 'phone', kind: 'expense', name: 'Phone', amount_minor: 2_000, day_of_month: 18 })
    const income = recurring({ id: 'salary', kind: 'income', name: 'Salary', amount_minor: 80_000, day_of_month: 21 })
    const args = { recurring: [phone, income], accountsById, from: '2030-01-15', to: '2030-01-31', reporting: 'EUR' as const, lookup }
    const unpaid = expandRecurring({ ...args, realizedKeys: new Set() })
    const paid = expandRecurring({ ...args, realizedKeys: new Set([occurrenceKey('phone', '2030-01-18')]) })
    expect(baseSummary({ commitments: toCommitments(unpaid), incomes: toIncomeEvents(unpaid) }).committedBeforeIncome).toBe(2_000)
    expect(baseSummary({ commitments: toCommitments(paid), incomes: toIncomeEvents(paid) }).committedBeforeIncome).toBe(0)
  })

  it('card-paid subscriptions count once as committed, in the reporting currency', () => {
    const sub = recurring({ id: 'ai', kind: 'expense', name: 'AI tool', amount_minor: 2_000, currency: 'USD', account_id: 'acc-card', day_of_month: 18 })
    const income = recurring({ id: 'salary', kind: 'income', name: 'Salary', amount_minor: 80_000, day_of_month: 21 })
    const events = expandRecurring({ recurring: [sub, income], accountsById, realizedKeys: new Set(), from: '2030-01-15', to: '2030-01-31', reporting: 'EUR', lookup })
    const commitments = toCommitments(events)
    expect(commitments).toEqual([{ label: 'AI tool', date: '2030-01-18', amount: 1_800, paidFrom: 'card', kind: 'bill' }])
  })

  it('emergency fund is excluded from available-to-spend', () => {
    const savings = { ...cash, id: 'acc-sav', type: 'savings' as const, opening_balance_minor: 40_000, is_emergency_fund: true }
    const accs = [bank, savings]
    const s = summarize({ today: '2030-01-15', reporting: 'EUR', accounts: accs, balances: computeBalances(accs, []), lookup, cashBuffer: 0, countForeignInAvailable: false })
    expect(s.emergencyFund).toBe(40_000)
    expect(s.availableToSpend).toBe(100_000)
  })
})

describe('monthlyEquivalent', () => {
  it('normalises frequencies to a monthly amount', async () => {
    const { monthlyEquivalent } = await import('./schedule')
    expect(monthlyEquivalent(2_100, 'weekly')).toBe(9_100) // EUR 21/week ≈ EUR 91/month
    expect(monthlyEquivalent(16_500, 'yearly')).toBe(1_375)
    expect(monthlyEquivalent(1_200, 'monthly', 3)).toBe(400)
    expect(monthlyEquivalent(16_500, 'once')).toBe(0)
  })
})
