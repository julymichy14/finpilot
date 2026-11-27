import { describe, expect, it } from 'vitest'
import { buildBoard } from './board'
import type { ExpectedEvent } from './schedule'

const ev = (p: Partial<ExpectedEvent> & Pick<ExpectedEvent, 'name' | 'due' | 'kind'>): ExpectedEvent => ({
  recurringId: p.name, scheduled: p.due, amountMinor: p.reportingMinor ?? 1_000, currency: 'EUR', reportingMinor: 1_000,
  paidFrom: 'cash', reliability: 'confirmed', ...p,
})

describe('buildBoard', () => {
  const base = { today: '2030-01-15', startCash: 100_000, until: '2030-02-15' }

  it('projects cash after each row, counting card-charged bills only through the statement', () => {
    const board = buildBoard({
      ...base,
      nextIncomeDate: '2030-01-21',
      events: [
        ev({ name: 'Streaming', due: '2030-01-16', kind: 'expense', paidFrom: 'card', reportingMinor: 999 }),
        ev({ name: 'Salary', due: '2030-01-21', kind: 'income', reportingMinor: 80_000 }),
        ev({ name: 'Rent', due: '2030-01-30', kind: 'expense', reportingMinor: 60_000 }),
      ],
      cardDues: [{ accountId: 'card', name: 'Card', dueDate: '2030-01-20', amount: 30_000 }],
    })
    expect(board.rows.map((r) => [r.date, r.cashAfter])).toEqual([
      ['2030-01-16', 100_000], // card-charged: cash unchanged
      ['2030-01-20', 70_000], // statement paid once from cash
      ['2030-01-21', 150_000],
      ['2030-01-30', 90_000],
    ])
  })

  it('lights the card statement when it is due on or before the next income (20th vs 21st)', () => {
    const board = buildBoard({ ...base, nextIncomeDate: '2030-01-21', events: [], cardDues: [{ accountId: 'c', name: 'Card', dueDate: '2030-01-20', amount: 1 }] })
    expect(board.rows[0]?.lit).toBe(true)
    const later = buildBoard({ ...base, nextIncomeDate: '2030-01-18', events: [], cardDues: [{ accountId: 'c', name: 'Card', dueDate: '2030-01-20', amount: 1 }] })
    expect(later.rows[0]?.lit).toBe(false)
  })

  it('keeps past-due unrecorded items out of the projection', () => {
    const board = buildBoard({ ...base, nextIncomeDate: null, events: [ev({ name: 'Phone', due: '2030-01-11', kind: 'expense' })], cardDues: [] })
    expect(board.rows).toHaveLength(0)
    expect(board.notRecorded.map((e) => e.name)).toEqual(['Phone'])
  })

  it('unknown amounts do not move the projection', () => {
    const board = buildBoard({ ...base, nextIncomeDate: null, events: [ev({ name: 'Mystery', due: '2030-01-20', kind: 'expense', amountMinor: null, reportingMinor: null })], cardDues: [] })
    expect(board.rows[0]?.cashAfter).toBe(100_000)
  })

  it('ignores card dues with nothing owed', () => {
    expect(buildBoard({ ...base, nextIncomeDate: null, events: [], cardDues: [{ accountId: 'c', name: 'Card', dueDate: '2030-01-20', amount: 0 }] }).rows).toHaveLength(0)
  })
})
