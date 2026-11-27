import { format, parseISO } from 'date-fns'
import { enGB, es } from 'date-fns/locale'
import { useCallback } from 'react'
import { useI18n } from '@/i18n'
import { formatMoney, type CurrencyCode } from '@/lib/money/money'

export type DateStyle = 'short' | 'medium' | 'long' | 'weekday' | 'month'

const PATTERNS: Record<DateStyle, string> = {
  short: 'd MMM',
  medium: 'd MMM yyyy',
  long: 'EEEE, d MMMM yyyy',
  weekday: 'EEE d MMM',
  month: 'MMMM yyyy',
}

export function useFormat() {
  const { locale } = useI18n()
  const money = useCallback(
    (minor: number, currency: CurrencyCode, opts?: Parameters<typeof formatMoney>[3]) => formatMoney(minor, currency, locale, opts),
    [locale],
  )
  const date = useCallback(
    (iso: string, style: DateStyle = 'medium') => format(parseISO(iso), PATTERNS[style], { locale: locale === 'es' ? es : enGB }),
    [locale],
  )
  return { money, date, locale }
}
