import { useMemo } from 'react'
import { createRateLookup } from '@/lib/currency/rates'
import { computeBalances } from '@/lib/finance/ledger'
import { addDays, todayISO } from '@/lib/finance/recurrence'
import { expandRecurring, nextCardDueDate, occurrenceKey, toCommitments, toIncomeEvents } from '@/lib/finance/schedule'
import { summarize } from '@/lib/finance/summary'
import type { CurrencyCode } from '@/lib/money/money'
import { useAccounts, useCreditCards, useRates, useRecurring, useSettings, useTransactions } from './useData'

const UPCOMING_DAYS = 60
const LOOKBACK_DAYS = 14

/** Everything derived from raw data: balances, expected events and the financial summary. */
export function useFinance() {
  const accounts = useAccounts()
  const cards = useCreditCards()
  const txs = useTransactions()
  const recurring = useRecurring()
  const rates = useRates()
  const settings = useSettings()
  const queries = [accounts, cards, txs, recurring, rates, settings]
  const isLoading = queries.some((q) => q.isLoading)
  const error = queries.find((q) => q.error)?.error ?? null

  const derived = useMemo(() => {
    if (!accounts.data || !cards.data || !txs.data || !recurring.data || !rates.data || !settings.data) return null
    const today = todayISO()
    const s = settings.data
    const reporting: CurrencyCode = s.reporting_currency
    const lookup = createRateLookup(rates.data)
    const accountsById = new Map(accounts.data.map((a) => [a.id, a]))
    const balances = computeBalances(accounts.data, txs.data)
    const realizedKeys = new Set(
      txs.data.filter((t) => t.recurring_id && t.occurrence_date).map((t) => occurrenceKey(t.recurring_id!, t.occurrence_date!)),
    )
    const recurrenceOptions = { monthEndRule: s.month_end_rule, weekendRule: s.weekend_rule }
    const events = expandRecurring({
      recurring: recurring.data,
      accountsById,
      realizedKeys,
      // Look back two weeks so bills that came due but were not recorded yet stay visible.
      from: addDays(today, -LOOKBACK_DAYS),
      to: addDays(today, UPCOMING_DAYS),
      reporting,
      lookup,
      options: recurrenceOptions,
    })
    const activeCardAccounts = new Set(accounts.data.filter((a) => a.type === 'credit_card' && !a.archived_at).map((a) => a.id))
    const cardDues = cards.data
      .filter((c) => activeCardAccounts.has(c.account_id))
      .map((c) => ({ accountId: c.account_id, dueDate: nextCardDueDate(c, today, recurrenceOptions) }))
    const summary = summarize({
      today,
      reporting,
      accounts: accounts.data,
      balances,
      lookup,
      cashBuffer: s.cash_buffer_minor,
      countForeignInAvailable: s.count_foreign_in_available,
      commitments: toCommitments(events),
      incomes: toIncomeEvents(events),
      cardDues,
    })
    return { today, reporting, lookup, accountsById, balances, events, cardDues, summary, realizedKeys, recurrenceOptions }
  }, [accounts.data, cards.data, txs.data, recurring.data, rates.data, settings.data])

  return {
    isLoading,
    error,
    refetch: () => queries.forEach((q) => q.refetch()),
    accounts: accounts.data ?? [],
    cards: cards.data ?? [],
    transactions: txs.data ?? [],
    recurring: recurring.data ?? [],
    rates: rates.data ?? [],
    settings: settings.data,
    derived,
  }
}
