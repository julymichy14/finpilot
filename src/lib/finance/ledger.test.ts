import { describe, expect, it } from 'vitest'
import { createRateLookup } from '@/lib/currency/rates'
import { bank, card, cash, foreign, OPENING, tx } from '@/tests/fixtures/demo'
import { cardOutstanding, computeBalances, expensesByCategory, periodTotals } from './ledger'

const accounts = [bank, cash, card, foreign]
const byId = new Map(accounts.map((a) => [a.id, a]))
const lookup = createRateLookup([{ base_currency: 'USD', quote_currency: 'EUR', rate: '0.9', rate_date: OPENING }])
const month = ['2030-01-01', '2030-01-31'] as const

describe('credit card accounting', () => {
  it('opening card balance is a liability, not an expense', () => {
    const balances = computeBalances(accounts, [])
    expect(cardOutstanding(balances.get('acc-card')!)).toBe(30_000)
    const totals = periodTotals([], byId, 'EUR', lookup, ...month)
    expect(totals.expenses).toBe(0)
  })

  it('purchase is an expense on the purchase date and increases the card liability', () => {
    const purchase = tx({ kind: 'expense', account_id: 'acc-card', amount_minor: 4_500, date: '2030-01-05', category_id: 'groceries' })
    const balances = computeBalances(accounts, [purchase])
    expect(balances.get('acc-card')).toBe(-34_500)
    expect(balances.get('acc-bank')).toBe(100_000) // bank untouched until the statement is paid
    expect(periodTotals([purchase], byId, 'EUR', lookup, ...month).expenses).toBe(4_500)
  })

  it('statement payment is a transfer: bank down, liability down, no second expense', () => {
    const purchase = tx({ kind: 'expense', account_id: 'acc-card', amount_minor: 4_500, date: '2030-01-05' })
    const payment = tx({
      kind: 'transfer', account_id: 'acc-bank', to_account_id: 'acc-card',
      amount_minor: 34_500, to_amount_minor: 34_500, date: '2030-01-20',
    })
    const balances = computeBalances(accounts, [purchase, payment])
    expect(balances.get('acc-bank')).toBe(65_500)
    expect(balances.get('acc-card')).toBe(0)
    const totals = periodTotals([purchase, payment], byId, 'EUR', lookup, ...month)
    expect(totals.expenses).toBe(4_500) // only the purchase
    expect(totals.income).toBe(0)
  })

  it('refund reduces the card balance and the category spend', () => {
    const purchase = tx({ kind: 'expense', account_id: 'acc-card', amount_minor: 6_000, category_id: 'shopping' })
    const refund = tx({ kind: 'refund', account_id: 'acc-card', amount_minor: 2_000, category_id: 'shopping' })
    const balances = computeBalances(accounts, [purchase, refund])
    expect(balances.get('acc-card')).toBe(-34_000)
    expect(expensesByCategory([purchase, refund], byId, 'EUR', lookup, ...month).get('shopping')).toBe(4_000)
  })

  it('subscription charged to the card is counted once (card), never against the bank', () => {
    const sub = tx({ kind: 'expense', account_id: 'acc-card', amount_minor: 999 })
    const balances = computeBalances(accounts, [sub])
    expect(balances.get('acc-bank')).toBe(100_000)
    expect(periodTotals([sub], byId, 'EUR', lookup, ...month).expenses).toBe(999)
  })
})

describe('transfers', () => {
  it('cash withdrawal moves money between own accounts and is neither income nor expense', () => {
    const atm = tx({ kind: 'transfer', account_id: 'acc-bank', to_account_id: 'acc-cash', amount_minor: 10_000, to_amount_minor: 10_000 })
    const balances = computeBalances(accounts, [atm])
    expect(balances.get('acc-bank')).toBe(90_000)
    expect(balances.get('acc-cash')).toBe(15_000)
    const totals = periodTotals([atm], byId, 'EUR', lookup, ...month)
    expect(totals).toMatchObject({ income: 0, expenses: 0 })
  })

  it('cross-currency transfer credits the destination amount', () => {
    const fx = tx({ kind: 'transfer', account_id: 'acc-usd', to_account_id: 'acc-bank', amount_minor: 10_000, currency: 'USD', to_amount_minor: 9_000 })
    const balances = computeBalances(accounts, [fx])
    expect(balances.get('acc-usd')).toBe(10_000)
    expect(balances.get('acc-bank')).toBe(109_000)
  })
})

describe('debt repayment', () => {
  it('principal reduces cash but only interest is an expense', () => {
    const repay = tx({ kind: 'debt_repayment', account_id: 'acc-bank', amount_minor: 20_500, principal_minor: 20_000, interest_minor: 500 })
    const balances = computeBalances(accounts, [repay])
    expect(balances.get('acc-bank')).toBe(79_500)
    expect(periodTotals([repay], byId, 'EUR', lookup, ...month).expenses).toBe(500)
  })
})

describe('balances', () => {
  it('ignores transactions before the opening snapshot date', () => {
    const old = tx({ kind: 'expense', account_id: 'acc-bank', amount_minor: 5_000, date: '2029-12-31' })
    expect(computeBalances(accounts, [old]).get('acc-bank')).toBe(100_000)
  })
  it('uses the settled amount when present', () => {
    const t = tx({ kind: 'expense', account_id: 'acc-bank', amount_minor: 2_000, currency: 'USD', account_amount_minor: 1_840, settled_amount_minor: 1_862 })
    expect(computeBalances(accounts, [t]).get('acc-bank')).toBe(98_138)
  })
  it('supports balance as of a date', () => {
    const later = tx({ kind: 'income', account_id: 'acc-bank', amount_minor: 1_000, date: '2030-02-01' })
    expect(computeBalances(accounts, [later], '2030-01-31').get('acc-bank')).toBe(100_000)
  })
  it('adjustments correct balances without affecting income or expenses', () => {
    const adj = tx({ kind: 'adjustment', account_id: 'acc-cash', amount_minor: -700 })
    expect(computeBalances(accounts, [adj]).get('acc-cash')).toBe(4_300)
    expect(periodTotals([adj], byId, 'EUR', lookup, ...month)).toMatchObject({ income: 0, expenses: 0 })
  })
})

describe('reporting currency', () => {
  it('converts foreign-currency account activity and flags missing rates', () => {
    const usdSpend = tx({ kind: 'expense', account_id: 'acc-usd', amount_minor: 1_000, currency: 'USD' })
    expect(periodTotals([usdSpend], byId, 'EUR', lookup, ...month).expenses).toBe(900)
    const none = createRateLookup([])
    expect(periodTotals([usdSpend], byId, 'EUR', none, ...month).unconverted).toEqual([usdSpend.id])
  })
})
