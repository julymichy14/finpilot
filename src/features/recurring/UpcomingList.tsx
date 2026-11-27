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
import type { TxPreset } from '@/features/transactions/TransactionForm'
import type { RecurringTransaction } from '@/types/db'

/** Transaction prefill for recording an expected occurrence (linked, so it can never be recorded twice). */
// eslint-disable-next-line react-refresh/only-export-components
export function eventPreset(e: ExpectedEvent, r: RecurringTransaction | undefined, today: string): TxPreset {
  return {
    mode: e.kind === 'income' ? 'income' : 'expense',
    account_id: r?.account_id ?? undefined,
    amount: e.amountMinor !== null ? minorToDecimalString(e.amountMinor, e.currency) : '',
    currency: e.currency,
    date: e.due <= today ? e.due : today,
    category_id: r?.category_id ?? null,
    description: e.name,
    recurring_id: e.recurringId,
    occurrence_date: e.scheduled,
  }
}

/** Expected (not yet recorded) income and bills with a one-tap way to record them. */
export function UpcomingList({ events, emptyText }: { events: ExpectedEvent[]; emptyText: string }) {
  const { t } = useI18n()
  const { date } = useFormat()
  const fin = useFinance()
  const { openTransaction } = useQuickAdd()
  const today = fin.derived?.today ?? ''
  const byId = new Map(fin.recurring.map((r) => [r.id, r]))

  if (events.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">{emptyText}</p>

  const record = (e: ExpectedEvent) => openTransaction({ preset: eventPreset(e, byId.get(e.recurringId), today) })

  return (
    <ul className="divide-y">
      {events.map((e) => {
        const overdue = e.due < today
        return (
          <li key={`${e.recurringId}-${e.scheduled}`} className="flex items-center gap-3 py-2.5">
            <div className={cn('w-14 shrink-0', overdue && 'text-signal-ink')}>
              <span className="board-fig block text-base leading-none font-semibold uppercase">{date(e.due, 'short')}</span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{e.name}</p>
              <div className="flex flex-wrap gap-1">
                {overdue && (
                  <Badge variant="outline" className="border-signal/50 text-signal-ink">
                    {t('recurring.notRecorded')}
                  </Badge>
                )}
                {e.paidFrom === 'card' && e.kind === 'expense' && (
                  <Badge variant="outline">
                    {t('paymentMethods.credit_card')}
                  </Badge>
                )}
                {e.reliability === 'uncertain' && (
                  <Badge variant="secondary">
                    {t('reliability.uncertain')}
                  </Badge>
                )}
              </div>
            </div>
            {e.amountMinor !== null ? (
              <Money minor={e.kind === 'income' ? e.amountMinor : -e.amountMinor} currency={e.currency} tone={e.kind === 'income' ? 'positive' : 'none'} sign="exceptZero" className="board-fig text-base font-semibold" />
            ) : (
              <span className="text-xs text-muted-foreground">{t('recurring.unknownAmount')}</span>
            )}
            <Button variant="outline" size="sm" className="shrink-0" onClick={() => record(e)} aria-label={`${t('overview.record')}: ${e.name}`}>
              {t('overview.record')}
            </Button>
          </li>
        )
      })}
    </ul>
  )
}
