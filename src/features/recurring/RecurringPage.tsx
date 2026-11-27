import { Plus } from 'lucide-react'
import { useState } from 'react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Money } from '@/components/Money'
import { ErrorState, PageSkeleton } from '@/components/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useFinance } from '@/hooks/useFinance'
import { useFormat } from '@/hooks/useFormat'
import { useI18n } from '@/i18n'
import { convertWithLookup } from '@/lib/currency/rates'
import { addDays, nextOccurrence } from '@/lib/finance/recurrence'
import { monthlyEquivalent } from '@/lib/finance/schedule'
import type { RecurringTransaction } from '@/types/db'
import { RecurringForm } from './RecurringForm'
import { UpcomingList } from './UpcomingList'

export function RecurringPage() {
  const { t } = useI18n()
  const fin = useFinance()
  const [editing, setEditing] = useState<{ kind: 'income' | 'expense'; existing?: RecurringTransaction } | null>(null)

  if (fin.isLoading) return <PageSkeleton />
  if (fin.error || !fin.derived) return <ErrorState error={fin.error ?? 'No data'} onRetry={fin.refetch} />

  const income = fin.recurring.filter((r) => r.kind === 'income')
  const bills = fin.recurring.filter((r) => r.kind === 'expense')
  const in30 = fin.derived.events.filter((e) => e.due <= addDays(fin.derived!.today, 30))

  return (
    <>
      <PageHeader
        title={t('recurring.title')}
        subtitle={t('recurring.subtitle')}
        actions={
          <>
            <Button variant="outline" onClick={() => setEditing({ kind: 'income' })}>
              <Plus className="size-4" />
              {t('recurring.addIncome')}
            </Button>
            <Button onClick={() => setEditing({ kind: 'expense' })}>
              <Plus className="size-4" />
              {t('recurring.addBill')}
            </Button>
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid content-start gap-6">
          <RecurringSection title={t('recurring.incomeSection')} items={income} empty={t('recurring.emptyIncome')} onEdit={(r) => setEditing({ kind: 'income', existing: r })} />
          <RecurringSection title={t('recurring.billsSection')} items={bills} empty={t('recurring.emptyBills')} onEdit={(r) => setEditing({ kind: 'expense', existing: r })} />
        </div>
        <Card className="h-fit gap-2">
          <CardHeader>
            <CardTitle className="text-base">{t('overview.upcoming')}</CardTitle>
          </CardHeader>
          <CardContent>
            <UpcomingList events={in30} emptyText={t('overview.upcomingEmpty')} />
          </CardContent>
        </Card>
      </div>

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing?.existing ? t('recurring.edit') : editing?.kind === 'income' ? t('recurring.newIncome') : t('recurring.newBill')}</DialogTitle>
            <DialogDescription>{editing?.kind === 'income' ? t('onboarding.incomeIntro') : t('onboarding.billsIntro')}</DialogDescription>
          </DialogHeader>
          {editing && <RecurringForm kind={editing.kind} existing={editing.existing} onDone={() => setEditing(null)} onCancel={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
    </>
  )
}

export function RecurringSection({ title, items, empty, onEdit }: { title: string; items: RecurringTransaction[]; empty: string; onEdit?: (r: RecurringTransaction) => void }) {
  const { t } = useI18n()
  const { money, date } = useFormat()
  const fin = useFinance()
  const d = fin.derived
  const accountsById = new Map(fin.accounts.map((a) => [a.id, a]))
  const total = items
    .filter((r) => r.is_active && r.amount_minor)
    .reduce((s, r) => s + (convertWithLookup(monthlyEquivalent(r.amount_minor!, r.frequency, r.interval_count), r.currency, d?.reporting ?? 'EUR', d!.lookup) ?? 0), 0)

  return (
    <section>
      {(title || total > 0) && (
        <div className="mb-2 flex items-baseline justify-between px-1">
          {title && <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>}
          {total > 0 && <span className="num ml-auto text-xs text-muted-foreground">{t('recurring.perMonth', { amount: money(total, d?.reporting ?? 'EUR') })}</span>}
        </div>
      )}
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">{empty}</p>
      ) : (
        <Card className="gap-0 divide-y p-0">
          {items.map((r) => {
            const next = r.is_active && d ? nextOccurrence({ ...r }, d.today, d.recurrenceOptions) : null
            const acc = r.account_id ? accountsById.get(r.account_id) : undefined
            const schedule = r.frequency === 'once' ? date(r.start_date) : `${t(`frequencies.${r.frequency}`)}${r.day_of_month ? ` · ${t('common.day')} ${r.day_of_month}` : ''}`
            const Row = onEdit ? 'button' : 'div'
            return (
              <Row key={r.id} type={onEdit ? 'button' : undefined} onClick={onEdit ? () => onEdit(r) : undefined} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/40">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 truncate text-sm font-medium">
                    {r.name}
                    {!r.is_active && <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">{t('recurring.inactive')}</Badge>}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {[schedule, acc?.name, next ? t('recurring.next', { date: date(next.due, 'short') }) : null].filter(Boolean).join(' · ')}
                  </p>
                </div>
                {r.amount_minor !== null ? (
                  <Money minor={r.amount_minor} currency={r.currency} className="text-sm font-medium" tone={r.is_active ? 'none' : 'muted'} />
                ) : (
                  <span className="text-xs text-muted-foreground">{t('recurring.unknownAmount')}</span>
                )}
              </Row>
            )
          })}
        </Card>
      )}
    </section>
  )
}
