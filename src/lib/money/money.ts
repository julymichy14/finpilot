/**
 * Money primitives. All amounts are integers in minor units (cents, centavos).
 * Floating point is only used at the very edge for display formatting.
 */

export const CURRENCIES = ['EUR', 'USD', 'HNL'] as const
export type CurrencyCode = (typeof CURRENCIES)[number]

export const CURRENCY_META: Record<CurrencyCode, { decimals: number; symbol: string }> = {
  EUR: { decimals: 2, symbol: '€' },
  USD: { decimals: 2, symbol: '$' },
  HNL: { decimals: 2, symbol: 'L' },
}

export function isCurrency(value: unknown): value is CurrencyCode {
  return typeof value === 'string' && (CURRENCIES as readonly string[]).includes(value)
}

export class MoneyError extends Error {
  override name = 'MoneyError'
}

export function assertSafeMinor(value: number): number {
  if (!Number.isSafeInteger(value)) {
    throw new MoneyError(`Amount is not a safe integer in minor units: ${value}`)
  }
  return value
}

/** Adds integer minor amounts, rejecting anything that is not a safe integer. */
export function sumMinor(values: Iterable<number>): number {
  let total = 0
  for (const v of values) {
    total = assertSafeMinor(total + assertSafeMinor(v))
  }
  return total
}

/**
 * Parses user input into minor units without floating point.
 * Accepts "2468", "2.468,50", "2,468.50", "9,99", "9.99", "-20", "€ 12".
 * Rule for a single separator type: if it is followed by exactly 3 digits it is a thousands
 * separator (no supported currency has 3 decimals), otherwise it is the decimal separator.
 * Returns null for input that is not a valid amount.
 */
export function parseAmount(input: string, currency: CurrencyCode = 'EUR'): number | null {
  const decimals = CURRENCY_META[currency].decimals
  let s = input.trim().replace(/[\s€$L]|EUR|USD|HNL/gi, '')
  if (s === '') return null
  let negative = false
  if (s.startsWith('-')) {
    negative = true
    s = s.slice(1)
  }
  if (!/^[\d.,]+$/.test(s)) return null

  const lastDot = s.lastIndexOf('.')
  const lastComma = s.lastIndexOf(',')
  let decimalSep: '.' | ',' | null = null
  if (lastDot >= 0 && lastComma >= 0) {
    decimalSep = lastDot > lastComma ? '.' : ','
  } else if (lastDot >= 0 || lastComma >= 0) {
    const sep = lastDot >= 0 ? '.' : ','
    const parts = s.split(sep)
    const tail = parts[parts.length - 1] ?? ''
    const isThousands = parts.length > 1 && tail.length === 3 && parts.slice(1).every((p) => p.length === 3)
    decimalSep = isThousands ? null : sep
    if (!isThousands && parts.length > 2) return null
  }

  let intPart = s
  let fracPart = ''
  if (decimalSep) {
    const idx = s.lastIndexOf(decimalSep)
    intPart = s.slice(0, idx)
    fracPart = s.slice(idx + 1)
  }
  intPart = intPart.replace(/[.,]/g, '')
  if (/[.,]/.test(fracPart)) return null
  if (fracPart.length > decimals) return null
  if (intPart === '' && fracPart === '') return null

  const digits = (intPart || '0') + fracPart.padEnd(decimals, '0')
  const value = BigInt(digits)
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) return null
  const n = Number(value)
  return negative ? -n : n
}

/** Exact decimal string, e.g. 246800 EUR -> "2468.00". */
export function minorToDecimalString(minor: number, currency: CurrencyCode = 'EUR'): string {
  assertSafeMinor(minor)
  const decimals = CURRENCY_META[currency].decimals
  const negative = minor < 0
  const abs = Math.abs(minor).toString().padStart(decimals + 1, '0')
  const int = abs.slice(0, abs.length - decimals)
  const frac = abs.slice(abs.length - decimals)
  return `${negative ? '-' : ''}${int}${decimals > 0 ? '.' + frac : ''}`
}

const formatterCache = new Map<string, Intl.NumberFormat>()

export function formatMoney(
  minor: number,
  currency: CurrencyCode,
  locale = 'en',
  opts: { signDisplay?: 'auto' | 'always' | 'exceptZero'; compact?: boolean } = {},
): string {
  const key = `${locale}|${currency}|${opts.signDisplay ?? 'auto'}|${opts.compact ? 'c' : ''}`
  let fmt = formatterCache.get(key)
  if (!fmt) {
    fmt = new Intl.NumberFormat(locale === 'es' ? 'es-ES' : 'en-IE', {
      style: 'currency',
      currency,
      signDisplay: opts.signDisplay ?? 'auto',
      ...(opts.compact ? { notation: 'compact', maximumFractionDigits: 1 } : {}),
    })
    formatterCache.set(key, fmt)
  }
  const decimals = CURRENCY_META[currency].decimals
  // Display only: dividing a safe integer by 10^decimals is exact enough for rendering.
  const value = minor / 10 ** decimals
  return fmt.format(value === 0 ? 0 : value) // normalise -0 so it never renders as "-€0.00"
}

/** Validates an exchange rate string: positive decimal, up to 10 fractional digits. */
export function isValidRate(rate: string): boolean {
  return /^\d+(\.\d{1,10})?$/.test(rate.trim()) && !/^0+(\.0+)?$/.test(rate.trim())
}

function parseRate(rate: string): { num: bigint; scale: bigint } {
  const r = rate.trim()
  if (!isValidRate(r)) throw new MoneyError(`Invalid exchange rate: ${rate}`)
  const [int, frac = ''] = r.split('.')
  return { num: BigInt((int ?? '0') + frac), scale: 10n ** BigInt(frac.length) }
}

/** Integer division rounding half away from zero. */
function divRoundHalfUp(n: bigint, d: bigint): bigint {
  const negative = n < 0n !== d < 0n
  const an = n < 0n ? -n : n
  const ad = d < 0n ? -d : d
  const q = (an * 2n + ad) / (ad * 2n)
  return negative ? -q : q
}

/**
 * Converts minor units with a rate expressed as "units of `to` per 1 unit of `from`".
 * Example: convertMinor(2000, '0.92', 'USD', 'EUR') === 1840 (USD 20.00 -> EUR 18.40).
 */
export function convertMinor(minor: number, rate: string, from: CurrencyCode, to: CurrencyCode): number {
  assertSafeMinor(minor)
  if (from === to) return minor
  const { num, scale } = parseRate(rate)
  const decDiff = CURRENCY_META[to].decimals - CURRENCY_META[from].decimals
  let numerator = BigInt(minor) * num
  let denominator = scale
  if (decDiff > 0) numerator *= 10n ** BigInt(decDiff)
  if (decDiff < 0) denominator *= 10n ** BigInt(-decDiff)
  return assertSafeMinor(Number(divRoundHalfUp(numerator, denominator)))
}

/** Inverts a rate string to the given precision (used to derive EUR->HNL from HNL->EUR). */
export function invertRate(rate: string, precision = 8): string {
  const { num, scale } = parseRate(rate)
  const factor = 10n ** BigInt(precision)
  const inv = divRoundHalfUp(scale * factor, num)
  const s = inv.toString().padStart(precision + 1, '0')
  return `${s.slice(0, s.length - precision)}.${s.slice(s.length - precision)}`.replace(/\.?0+$/, '')
}
