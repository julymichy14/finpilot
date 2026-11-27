import { convertMinor, invertRate, type CurrencyCode } from '@/lib/money/money'

export interface RateRecord {
  base_currency: CurrencyCode
  quote_currency: CurrencyCode
  /** Units of quote per 1 unit of base, as a decimal string. */
  rate: string
  rate_date: string // YYYY-MM-DD
}

export interface RateLookup {
  /** Rate to convert `from` -> `to` as of `date`, or null when unknown. */
  get(from: CurrencyCode, to: CurrencyCode, date?: string): string | null
}

/**
 * Builds a lookup from stored rates. For each pair it uses the most recent rate on or before
 * the requested date, falling back to the inverse pair when only that one is stored.
 * When no date is given the latest rate is used.
 */
export function createRateLookup(records: readonly RateRecord[]): RateLookup {
  const byPair = new Map<string, RateRecord[]>()
  for (const r of records) {
    const key = `${r.base_currency}>${r.quote_currency}`
    const list = byPair.get(key) ?? []
    list.push(r)
    byPair.set(key, list)
  }
  for (const list of byPair.values()) list.sort((a, b) => a.rate_date.localeCompare(b.rate_date))

  const pick = (key: string, date?: string): RateRecord | null => {
    const list = byPair.get(key)
    if (!list || list.length === 0) return null
    if (!date) return list[list.length - 1] ?? null
    let found: RateRecord | null = null
    for (const r of list) {
      if (r.rate_date <= date) found = r
      else break
    }
    // No rate on or before the date: use the earliest known rather than nothing.
    return found ?? list[0] ?? null
  }

  return {
    get(from, to, date) {
      if (from === to) return '1'
      const direct = pick(`${from}>${to}`, date)
      if (direct) return direct.rate
      const inverse = pick(`${to}>${from}`, date)
      if (inverse) return invertRate(inverse.rate)
      return null
    },
  }
}

/** Converts using a lookup; returns null when the rate is missing (callers must surface this). */
export function convertWithLookup(
  minor: number,
  from: CurrencyCode,
  to: CurrencyCode,
  lookup: RateLookup,
  date?: string,
): number | null {
  if (from === to) return minor
  const rate = lookup.get(from, to, date)
  return rate === null ? null : convertMinor(minor, rate, from, to)
}
