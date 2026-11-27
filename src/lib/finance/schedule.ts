/**
 * Turns recurring definitions into dated expected events, skipping occurrences that already
 * have a real transaction (recurring_id + occurrence_date) so nothing is counted twice.
 */
import { convertWithLookup, type RateLookup } from '@/lib/currency/rates'
import type { CurrencyCode } from '@/lib/money/money'
import type { Account, CreditCard, RecurringTransaction } from '@/types/db'
import { generateOccurrences, type RecurrenceOptions } from './recurrence'
import type { Commitment, IncomeEvent } from './summary'

export interface ExpectedEvent {
  recurringId: string
  name: string
  kind: RecurringTransaction['kind']
  scheduled: string
  due: string
  amountMinor: number | null
  currency: CurrencyCode
  /** Reporting-currency amount, or null when the amount or rate is unknown. */
  reportingMinor: number | null
  paidFrom: 'cash' | 'card'
  reliability: RecurringTransaction['reliability']
}

export interface ExpandInput {
  recurring: readonly RecurringTransaction[]
  accountsById: ReadonlyMap<string, Pick<Account, 'type'>>
  /** Keys `${recurring_id}|${occurrence_date}` that already have a transaction. */
  realizedKeys: ReadonlySet<string>
  from: string
  to: string
  reporting: CurrencyCode
  lookup: RateLookup
  options?: RecurrenceOptions
  /** Extra filter, e.g. paused/cancelled subscriptions (Phase 2). */
  isActiveOn?: (r: RecurringTransaction, date: string) => boolean
}

export const occurrenceKey = (recurringId: string, date: string) => `${recurringId}|${date}`

export function expandRecurring(input: ExpandInput): ExpectedEvent[] {
  const events: ExpectedEvent[] = []
  for (const r of input.recurring) {
    if (!r.is_active) continue
    const occ = generateOccurrences(
      { frequency: r.frequency, interval_count: r.interval_count, day_of_month: r.day_of_month, start_date: r.start_date, end_date: r.end_date },
      input.from,
      input.to,
      input.options,
    )
    const account = r.account_id ? input.accountsById.get(r.account_id) : undefined
    const paidFrom: 'cash' | 'card' =
      account?.type === 'credit_card' || r.payment_method === 'credit_card' ? 'card' : 'cash'
    for (const o of occ) {
      if (input.realizedKeys.has(occurrenceKey(r.id, o.scheduled))) continue
      if (input.isActiveOn && !input.isActiveOn(r, o.scheduled)) continue
      const reportingMinor =
        r.amount_minor === null ? null : convertWithLookup(r.amount_minor, r.currency, input.reporting, input.lookup, o.due)
      events.push({
        recurringId: r.id,
        name: r.name,
        kind: r.kind,
        scheduled: o.scheduled,
        due: o.due,
        amountMinor: r.amount_minor,
        currency: r.currency,
        reportingMinor,
        paidFrom,
        reliability: r.reliability,
      })
    }
  }
  return events.sort((a, b) => a.due.localeCompare(b.due) || a.name.localeCompare(b.name))
}

export function toIncomeEvents(events: readonly ExpectedEvent[]): IncomeEvent[] {
  return events
    .filter((e) => e.kind === 'income' && e.reportingMinor !== null)
    .map((e) => ({ label: e.name, date: e.due, amount: e.reportingMinor ?? 0, reliable: e.reliability !== 'uncertain' }))
}

export function toCommitments(events: readonly ExpectedEvent[]): Commitment[] {
  return events
    .filter((e) => e.kind === 'expense')
    .map((e) => ({ label: e.name, date: e.due, amount: e.reportingMinor ?? 0, paidFrom: e.paidFrom, kind: 'bill' as const }))
}

/** Next statement payment date for a card from its config (explicit date wins over payment day). */
export function nextCardDueDate(card: Pick<CreditCard, 'next_payment_date' | 'payment_day'>, today: string, options?: RecurrenceOptions): string | null {
  if (card.next_payment_date && card.next_payment_date >= today) return card.next_payment_date
  if (!card.payment_day) return null
  const occ = generateOccurrences(
    { frequency: 'monthly', day_of_month: card.payment_day, start_date: today },
    today,
    // ~13 months ahead is always enough to find the next monthly date.
    `${Number(today.slice(0, 4)) + 2}${today.slice(4)}`,
    options,
  )
  return occ[0]?.due ?? null
}

/** Approximate monthly cost of a recurring amount (integer minor units, half-up). */
export function monthlyEquivalent(amountMinor: number, frequency: RecurringTransaction['frequency'], interval = 1): number {
  const perYear: Record<RecurringTransaction['frequency'], number> = { once: 0, weekly: 52, biweekly: 26, monthly: 12, quarterly: 4, yearly: 1 }
  const n = perYear[frequency] / Math.max(1, interval)
  return Math.round((amountMinor * n) / 12)
}
