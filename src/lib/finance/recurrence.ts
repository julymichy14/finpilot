/**
 * Deterministic recurrence expansion with configurable month-end and weekend rules.
 * Dates are plain ISO strings (YYYY-MM-DD) handled as calendar dates, never as instants,
 * so time zones and DST cannot shift a payment day.
 */
import type { Frequency, MonthEndRule, WeekendRule } from '@/types/db'

export interface RecurrenceRule {
  frequency: Frequency
  interval_count?: number
  /** For monthly/quarterly/yearly: preferred day (1–31). Defaults to the start date's day. */
  day_of_month?: number | null
  start_date: string
  end_date?: string | null
}

export interface RecurrenceOptions {
  monthEndRule?: MonthEndRule
  weekendRule?: WeekendRule
  /** ISO dates treated as non-business days (public holidays), when weekendRule is not 'none'. */
  holidays?: ReadonlySet<string>
}

export interface Occurrence {
  /** Nominal date from the rule (used as the stable occurrence key for de-duplication). */
  scheduled: string
  /** Date after month-end and business-day adjustments (when money actually moves). */
  due: string
}

// ---- calendar helpers (UTC-based arithmetic on date-only values) ----

export function parseISODate(iso: string): { y: number; m: number; d: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!match) throw new Error(`Invalid ISO date: ${iso}`)
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) }
}

export function toISODate(y: number, m: number, d: number): string {
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.toISOString().slice(0, 10)
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

export function addDays(iso: string, days: number): string {
  const { y, m, d } = parseISODate(iso)
  return toISODate(y, m, d + days)
}

export function weekday(iso: string): number {
  const { y, m, d } = parseISODate(iso)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

export function todayISO(now = new Date()): string {
  // Local calendar date of the user, not UTC.
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** Date for a preferred day in a given month, applying the month-end rule when the day doesn't exist. */
export function dayInMonth(y: number, m: number, day: number, rule: MonthEndRule = 'last_day'): string {
  const dim = daysInMonth(y, m)
  if (day <= dim) return toISODate(y, m, day)
  return rule === 'last_day' ? toISODate(y, m, dim) : toISODate(y, m + 1, 1)
}

export function isBusinessDay(iso: string, holidays?: ReadonlySet<string>): boolean {
  const wd = weekday(iso)
  return wd !== 0 && wd !== 6 && !holidays?.has(iso)
}

export function adjustForBusinessDay(iso: string, rule: WeekendRule, holidays?: ReadonlySet<string>): string {
  if (rule === 'none') return iso
  const step = rule === 'previous_business_day' ? -1 : 1
  let d = iso
  for (let i = 0; i < 10 && !isBusinessDay(d, holidays); i++) d = addDays(d, step)
  return d
}

function monthsStep(freq: Frequency): number {
  switch (freq) {
    case 'monthly':
      return 1
    case 'quarterly':
      return 3
    case 'yearly':
      return 12
    default:
      return 0
  }
}

/**
 * All occurrences whose *due* date falls within [from, to] inclusive.
 * Iteration is anchored on the rule start, so results are stable regardless of the window.
 */
export function generateOccurrences(
  rule: RecurrenceRule,
  from: string,
  to: string,
  opts: RecurrenceOptions = {},
): Occurrence[] {
  const monthEndRule = opts.monthEndRule ?? 'last_day'
  const weekendRule = opts.weekendRule ?? 'none'
  const interval = Math.max(1, rule.interval_count ?? 1)
  const end = rule.end_date && rule.end_date < to ? rule.end_date : to
  const out: Occurrence[] = []
  const push = (scheduled: string) => {
    if (scheduled < rule.start_date || scheduled > end) return
    const due = adjustForBusinessDay(scheduled, weekendRule, opts.holidays)
    if (due >= from && due <= to) out.push({ scheduled, due })
  }

  if (rule.frequency === 'once') {
    push(rule.start_date)
    return out
  }

  if (rule.frequency === 'weekly' || rule.frequency === 'biweekly') {
    const stepDays = (rule.frequency === 'weekly' ? 7 : 14) * interval
    // Allow a few days of look-back so a business-day shift into the window is caught.
    for (let d = rule.start_date; d <= end; d = addDays(d, stepDays)) {
      if (d >= addDays(from, -7)) push(d)
    }
    return out
  }

  const step = monthsStep(rule.frequency) * interval
  const start = parseISODate(rule.start_date)
  const day = rule.day_of_month ?? start.d
  const endParts = parseISODate(end)
  const fromParts = parseISODate(from)
  // Skip whole periods before the window (minus one for business-day shifts).
  const monthsToFrom = (fromParts.y - start.y) * 12 + (fromParts.m - start.m)
  let k = Math.max(0, Math.floor(monthsToFrom / step) - 1)
  for (; ; k++) {
    const totalMonths = start.m - 1 + k * step
    const y = start.y + Math.floor(totalMonths / 12)
    const m = (totalMonths % 12) + 1
    if (y > endParts.y || (y === endParts.y && m > endParts.m)) break
    push(dayInMonth(y, m, day, monthEndRule))
  }
  return out
}

/** Next occurrence on or after `from` (searches up to ~2 years ahead). */
export function nextOccurrence(rule: RecurrenceRule, from: string, opts: RecurrenceOptions = {}): Occurrence | null {
  const horizon = addDays(from, 750)
  return generateOccurrences(rule, from, horizon, opts)[0] ?? null
}

/** True for a real calendar date in YYYY-MM-DD form (rejects 2030-13-01, 2031-02-30). */
export function isValidISODate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false
  const { y, m, d } = parseISODate(iso)
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m)
}
