/**
 * The departure board: upcoming money ranked by date with a projected cash balance after each row.
 *
 * Rules (each euro counted once):
 *  - income arrives: cash +
 *  - a bill paid from cash/bank leaves: cash −
 *  - a bill charged to the card leaves the card, not cash: cash unchanged (it is paid with the statement)
 *  - a card statement payment leaves cash once, for the card's current outstanding balance
 *  - occurrences already past their date but not recorded are listed separately and never
 *    projected, because they may already be inside the real balance
 */
import type { ExpectedEvent } from './schedule'

export interface CardDueRow {
  accountId: string
  name: string
  dueDate: string
  /** Outstanding balance in the reporting currency (positive). */
  amount: number
}

export type BoardRow =
  | { type: 'event'; key: string; date: string; event: ExpectedEvent; direction: 'leave' | 'arrive'; amount: number | null; cashAfter: number | null; lit: boolean }
  | { type: 'card'; key: string; date: string; card: CardDueRow; direction: 'leave'; amount: number; cashAfter: number | null; lit: boolean }

export interface Board {
  rows: BoardRow[]
  /** Past-due occurrences with no transaction yet (shown apart, not projected). */
  notRecorded: ExpectedEvent[]
}

export function buildBoard(input: {
  today: string
  startCash: number
  events: readonly ExpectedEvent[]
  cardDues: readonly CardDueRow[]
  nextIncomeDate: string | null
  until: string
}): Board {
  const notRecorded = input.events.filter((e) => e.due < input.today)
  const rows: BoardRow[] = []
  for (const e of input.events) {
    if (e.due < input.today || e.due > input.until || e.kind === 'transfer') continue
    rows.push({
      type: 'event',
      key: `${e.recurringId}|${e.scheduled}`,
      date: e.due,
      event: e,
      direction: e.kind === 'income' ? 'arrive' : 'leave',
      amount: e.reportingMinor,
      cashAfter: null,
      lit: false,
    })
  }
  for (const c of input.cardDues) {
    if (c.dueDate < input.today || c.dueDate > input.until || c.amount <= 0) continue
    rows.push({
      type: 'card',
      key: `card|${c.accountId}|${c.dueDate}`,
      date: c.dueDate,
      card: c,
      direction: 'leave',
      amount: c.amount,
      cashAfter: null,
      // Lit when the statement is due on or before the next reliable income.
      lit: input.nextIncomeDate === null || c.dueDate <= input.nextIncomeDate,
    })
  }
  // Same day: money arrives before it leaves only if it is income; otherwise keep a stable order.
  rows.sort((a, b) => a.date.localeCompare(b.date) || (a.direction === b.direction ? a.key.localeCompare(b.key) : a.direction === 'leave' ? -1 : 1))

  let cash = input.startCash
  for (const r of rows) {
    if (r.amount === null) {
      r.cashAfter = cash
      continue
    }
    if (r.direction === 'arrive') cash += r.amount
    else if (r.type === 'card' || r.event.paidFrom === 'cash') cash -= r.amount
    r.cashAfter = cash
  }
  return { rows, notRecorded }
}
