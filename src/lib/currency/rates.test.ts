import { describe, expect, it } from 'vitest'
import { convertWithLookup, createRateLookup } from './rates'

describe('createRateLookup', () => {
  const lookup = createRateLookup([
    { base_currency: 'USD', quote_currency: 'EUR', rate: '0.90', rate_date: '2030-01-01' },
    { base_currency: 'USD', quote_currency: 'EUR', rate: '0.95', rate_date: '2030-02-01' },
    { base_currency: 'EUR', quote_currency: 'HNL', rate: '25', rate_date: '2030-01-01' },
  ])

  it('uses the latest rate on or before the date', () => {
    expect(lookup.get('USD', 'EUR', '2030-01-15')).toBe('0.90')
    expect(lookup.get('USD', 'EUR', '2030-03-01')).toBe('0.95')
    expect(lookup.get('USD', 'EUR')).toBe('0.95')
  })
  it('falls back to the inverse pair', () => {
    expect(lookup.get('HNL', 'EUR', '2030-01-15')).toBe('0.04')
    expect(convertWithLookup(150_000, 'HNL', 'EUR', lookup)).toBe(6_000)
  })
  it('returns null for unknown pairs instead of guessing', () => {
    expect(lookup.get('USD', 'HNL')).toBeNull()
    expect(convertWithLookup(100, 'USD', 'HNL', lookup)).toBeNull()
  })
})
