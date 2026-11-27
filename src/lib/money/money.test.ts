import { describe, expect, it } from 'vitest'
import { convertMinor, formatMoney, invertRate, isValidRate, minorToDecimalString, parseAmount, sumMinor } from './money'

describe('parseAmount', () => {
  it.each([
    ['2468', 246_800],
    ['2.468', 246_800],
    ['2,468', 246_800],
    ['2.468,50', 246_850],
    ['2,468.50', 246_850],
    ['9,99', 999],
    ['9.99', 999],
    ['9.9', 990],
    ['0,5', 50],
    ['-20', -2_000],
    ['€ 12', 1_200],
    ['1.234.567,89', 123_456_789],
    ['9.999', 999_900], // German thousands separator
  ])('parses %s', (input, expected) => {
    expect(parseAmount(input, 'EUR')).toBe(expected)
  })

  it.each(['', 'abc', '1.2.3', '1,2,3', '--5', '12.345,678'])('rejects %s', (input) => {
    expect(parseAmount(input, 'EUR')).toBeNull()
  })

  it('avoids floating-point error (0.1 + 0.2)', () => {
    expect(sumMinor([parseAmount('0.1')!, parseAmount('0.2')!])).toBe(30)
  })
})

describe('minorToDecimalString', () => {
  it('formats exactly', () => {
    expect(minorToDecimalString(246_800)).toBe('2468.00')
    expect(minorToDecimalString(-5)).toBe('-0.05')
    expect(minorToDecimalString(0)).toBe('0.00')
  })
})

describe('convertMinor', () => {
  it('converts USD subscription to EUR with half-up rounding', () => {
    expect(convertMinor(2_000, '0.92', 'USD', 'EUR')).toBe(1_840)
    expect(convertMinor(999, '0.925', 'USD', 'EUR')).toBe(924) // 9.24075 -> 9.24
    expect(convertMinor(1, '0.5', 'EUR', 'USD')).toBe(1) // 0.5 cent rounds up
    expect(convertMinor(-1, '0.5', 'EUR', 'USD')).toBe(-1) // away from zero
  })
  it('is identity for the same currency', () => {
    expect(convertMinor(12_345, '7', 'EUR', 'EUR')).toBe(12_345)
  })
  it('handles HNL', () => {
    expect(convertMinor(150_000, '0.0375', 'HNL', 'EUR')).toBe(5_625)
  })
  it('rejects invalid rates', () => {
    expect(() => convertMinor(100, '0', 'USD', 'EUR')).toThrow()
    expect(() => convertMinor(100, '-1', 'USD', 'EUR')).toThrow()
    expect(isValidRate('1e3')).toBe(false)
  })
  it('inverts rates', () => {
    expect(invertRate('0.5')).toBe('2')
    expect(invertRate('4')).toBe('0.25')
  })
})

describe('formatMoney', () => {
  it('formats per locale', () => {
    expect(formatMoney(246_800, 'EUR', 'en')).toContain('2,468.00')
    expect(formatMoney(246_800, 'EUR', 'es')).toMatch(/2\.?468,00/)
  })
})

describe('sumMinor', () => {
  it('rejects non-integers', () => {
    expect(() => sumMinor([1.5])).toThrow()
  })
})
