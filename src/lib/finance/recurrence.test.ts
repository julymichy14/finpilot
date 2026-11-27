import { describe, expect, it } from 'vitest'
import { adjustForBusinessDay, dayInMonth, generateOccurrences, nextOccurrence } from './recurrence'

describe('month-end handling', () => {
  it('day 30 in February falls back to the last day by default', () => {
    expect(dayInMonth(2031, 2, 30)).toBe('2031-02-28')
    expect(dayInMonth(2032, 2, 30)).toBe('2032-02-29') // leap year
  })
  it('can roll to the first of the next month instead', () => {
    expect(dayInMonth(2031, 2, 30, 'next_month_first')).toBe('2031-03-01')
  })
  it('monthly rent on the 30th across a February', () => {
    const occ = generateOccurrences({ frequency: 'monthly', day_of_month: 30, start_date: '2031-01-01' }, '2031-01-01', '2031-03-31')
    expect(occ.map((o) => o.due)).toEqual(['2031-01-30', '2031-02-28', '2031-03-30'])
  })
  it('day 31 in a 30-day month', () => {
    const occ = generateOccurrences({ frequency: 'monthly', day_of_month: 31, start_date: '2031-04-01' }, '2031-04-01', '2031-05-31')
    expect(occ.map((o) => o.due)).toEqual(['2031-04-30', '2031-05-31'])
  })
})

describe('weekend and holiday adjustment', () => {
  // 2031-02-01 is a Saturday
  it('moves to the previous or next business day', () => {
    expect(adjustForBusinessDay('2031-02-01', 'previous_business_day')).toBe('2031-01-31')
    expect(adjustForBusinessDay('2031-02-01', 'next_business_day')).toBe('2031-02-03')
    expect(adjustForBusinessDay('2031-02-01', 'none')).toBe('2031-02-01')
  })
  it('skips configured public holidays', () => {
    expect(adjustForBusinessDay('2031-12-25', 'next_business_day', new Set(['2031-12-25', '2031-12-26']))).toBe('2031-12-29')
  })
  it('keeps the nominal date as the occurrence key', () => {
    const [o] = generateOccurrences({ frequency: 'monthly', day_of_month: 1, start_date: '2031-02-01' }, '2031-01-25', '2031-02-10', { weekendRule: 'previous_business_day' })
    expect(o).toEqual({ scheduled: '2031-02-01', due: '2031-01-31' })
  })
})

describe('frequencies', () => {
  it('weekly groceries', () => {
    const occ = generateOccurrences({ frequency: 'weekly', start_date: '2031-01-06' }, '2031-01-01', '2031-01-31')
    expect(occ.map((o) => o.due)).toEqual(['2031-01-06', '2031-01-13', '2031-01-20', '2031-01-27'])
  })
  it('one-time university fee only occurs once', () => {
    const rule = { frequency: 'once' as const, start_date: '2031-01-15' }
    expect(generateOccurrences(rule, '2030-12-01', '2031-12-31')).toHaveLength(1)
    expect(generateOccurrences(rule, '2031-02-01', '2031-12-31')).toHaveLength(0)
  })
  it('respects start and end dates', () => {
    const occ = generateOccurrences({ frequency: 'monthly', day_of_month: 21, start_date: '2031-01-25', end_date: '2031-04-01' }, '2031-01-01', '2031-12-31')
    expect(occ.map((o) => o.due)).toEqual(['2031-02-21', '2031-03-21'])
  })
  it('quarterly and yearly', () => {
    expect(generateOccurrences({ frequency: 'quarterly', day_of_month: 15, start_date: '2031-01-15' }, '2031-01-01', '2031-12-31')).toHaveLength(4)
    expect(generateOccurrences({ frequency: 'yearly', start_date: '2031-03-01' }, '2031-01-01', '2033-12-31')).toHaveLength(3)
  })
  it('is stable regardless of window start (long-running rules)', () => {
    const rule = { frequency: 'monthly' as const, day_of_month: 11, start_date: '2020-01-11' }
    expect(generateOccurrences(rule, '2031-06-01', '2031-06-30').map((o) => o.due)).toEqual(['2031-06-11'])
  })
  it('finds the next occurrence', () => {
    expect(nextOccurrence({ frequency: 'monthly', day_of_month: 21, start_date: '2030-01-01' }, '2031-11-27')?.due).toBe('2031-12-21')
  })
})
