import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Field, NativeSelect } from '@/components/form/fields'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useRates, useSettings, useTableMutations } from '@/hooks/useData'
import { useFormat } from '@/hooks/useFormat'
import { useI18n } from '@/i18n'
import { todayISO } from '@/lib/finance/recurrence'
import { CURRENCIES, isValidRate, type CurrencyCode } from '@/lib/money/money'

export function RatesEditor({ suggestPairs = [] }: { suggestPairs?: CurrencyCode[] }) {
  const { t } = useI18n()
  const { date } = useFormat()
  const rates = useRates().data ?? []
  const reporting = useSettings().data?.reporting_currency ?? 'EUR'
  const { insert, remove } = useTableMutations('exchange_rates')
  const firstForeign = suggestPairs.find((c) => c !== reporting) ?? CURRENCIES.find((c) => c !== reporting) ?? 'USD'
  const [base, setBase] = useState<CurrencyCode>(firstForeign)
  const [quote, setQuote] = useState<CurrencyCode>(reporting)
  const [rate, setRate] = useState('')
  const [rateDate, setRateDate] = useState(todayISO())
  const invalid = !isValidRate(rate) || base === quote

  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    if (invalid) return
    try {
      await insert.mutateAsync([{ base_currency: base, quote_currency: quote, rate: rate.trim(), rate_date: rateDate, source: 'manual' }])
      setRate('')
      toast.success(t('common.saved'))
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  const sorted = [...rates].sort((a, b) => b.rate_date.localeCompare(a.rate_date) || a.base_currency.localeCompare(b.base_currency))
  return (
    <div className="grid gap-4">
      <form onSubmit={add} className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[6rem_6rem_1fr_10rem_auto]" noValidate>
        <Field label={t('settings.rateBase')} htmlFor="rate-base">
          <NativeSelect id="rate-base" value={base} onChange={(e) => setBase(e.target.value as CurrencyCode)}>
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={t('settings.rateQuote')} htmlFor="rate-quote">
          <NativeSelect id="rate-quote" value={quote} onChange={(e) => setQuote(e.target.value as CurrencyCode)}>
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={`${t('settings.rate')} (1 ${base} = ? ${quote})`} htmlFor="rate-val" error={rate && !isValidRate(rate) ? t('validation.rate') : undefined}>
          <Input id="rate-val" inputMode="decimal" className="num" placeholder="0.92" value={rate} onChange={(e) => setRate(e.target.value.replace(',', '.'))} />
        </Field>
        <Field label={t('settings.rateDate')} htmlFor="rate-date">
          <Input id="rate-date" type="date" value={rateDate} onChange={(e) => setRateDate(e.target.value)} />
        </Field>
        <Button type="submit" disabled={invalid || insert.isPending} className="col-span-2 sm:col-span-1">
          {t('settings.addRate')}
        </Button>
      </form>
      {sorted.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('settings.noRates')}</p>
      ) : (
        <ul className="divide-y rounded-md border">
          {sorted.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span className="num">
                1 {r.base_currency} = <span className="font-medium">{r.rate}</span> {r.quote_currency}
              </span>
              <span className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">{date(r.rate_date)}</span>
                <Button variant="ghost" size="icon" className="size-7" onClick={() => remove.mutate(r.id)} aria-label={t('common.delete')}>
                  <Trash2 className="size-3.5" />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
