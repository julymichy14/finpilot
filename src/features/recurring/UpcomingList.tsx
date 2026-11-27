import { Check } from 'lucide-react'
import { useQuickAdd } from '@/app/quickAdd'
import { Money } from '@/components/Money'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useFinance } from '@/hooks/useFinance'
import { useFormat } from '@/hooks/useFormat'
import { useI18n } from '@/i18n'
import type { ExpectedEvent } from '@/lib/finance/schedule'
import { minorToDecimalString } from '@/lib/money/money'
import { cn } from '@/lib/utils'

/** Expected (not yet recorded) income and bills with a one-tap way to record them. */
export function UpcomingList({ events, emptyText }: { events: ExpectedEvent[]; emptyText: string }) {
  const { t } = useI18n()
  const { date } = useFormat()
  const fin = useFinance()
  const { openTransaction } = useQuickAdd()
  const today = fin.derived?.today ?? ''
  const byId = new Map(fin.recurring.map((r) => [r.id, r]))

  if (events.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">{emptyText}</p>

  const record = (e: ExpectedEvent) => {
    const r = byId.get(e.recurringId)
    openTransaction({
      preset: {
        mode: e.kind === 'income' ? 'income' : 'expense',
        account_id: r?.account_id ?? undefined,
        amount: e.amountMinor !== null ? minorToDecimalString(e.amountMinor, e.currency) : '',
        currency: e.currency,
        date: e.due <= today ? e.due : today,
        category_id: r?.category_id ?? null,
        description: e.name,
        recurring_id: e.recurringId,
        occurrence_date: e.scheduled,
      },
    })
  }

  return (
    <ul className="divide-y">
      {events.map((e) => {
        const overdue = e.due < today
        return (
          <li key={`${e.recurringId}-${e.scheduled}`} className="flex items-center gap-3 py-2.5">
            <div className={cn('w-14 shrink-0 text-xs', overdue ? 'text-warning' : 'text-muted-foreground')}>
              <span className="num block font-medium">{date(e.due, 'short')}</span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{e.name}</p>
              <div className="flex flex-wrap gap-1">
                {overdue && (
                  <Badge variant="outline" className="h-4 border-warning/50 px-1.5 text-[10px] text-warning">
                    {t('recurring.notRecorded')}
                  </Badge>
                )}
                {e.paidFrom === 'card' && e.kind === 'expense' && (
                  <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                    {t('paymentMethods.credit_card')}
                  </Badge>
                )}
                {e.reliability === 'uncertain' && (
                  <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                    {t('reliability.uncertain')}
                  </Badge>
                )}
              </div>
            </div>
            {e.amountMinor !== null ? (
              <Money minor={e.kind === 'income' ? e.amountMinor : -e.amountMinor} currency={e.currency} tone={e.kind === 'income' ? 'positive' : 'none'} sign="exceptZero" className="text-sm" />
            ) : (
              <span className="text-xs text-muted-foreground">{t('recurring.unknownAmount')}</span>
            )}
            <Button variant="ghost" size="icon" className="size-8 shrink-0" onClick={() => record(e)} aria-label={e.kind === 'income' ? t('recurring.markReceived') : t('recurring.markPaid')} title={e.kind === 'income' ? t('recurring.markReceived') : t('recurring.markPaid')}>
              <Check className="size-4" />
            </Button>
          </li>
        )
      })}
    </ul>
  )
}
