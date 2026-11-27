import { ArrowRight, Plus, Wallet } from 'lucide-react'
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useQuickAdd } from '@/app/quickAdd'
import { Money } from '@/components/Money'
import { EmptyState, ErrorState, PageSkeleton } from '@/components/states'
import { Button } from '@/components/ui/button'
import { eventPreset } from '@/features/recurring/UpcomingList'
import { useFinance } from '@/hooks/useFinance'
import { useFormat } from '@/hooks/useFormat'
import { useI18n } from '@/i18n'
import { convertWithLookup } from '@/lib/currency/rates'
import { buildBoard, type BoardRow, type CardDueRow } from '@/lib/finance/board'
import { cardOutstanding, periodTotals } from '@/lib/finance/ledger'
import { addDays } from '@/lib/finance/recurrence'
import type { ExpectedEvent } from '@/lib/finance/schedule'
import type { SummaryWarning } from '@/lib/finance/summary'
import type { CurrencyCode } from '@/lib/money/money'
import { cn } from '@/lib/utils'
import { BoardFrame } from '@/components/BoardFrame'
import { ArrivingBoard, LeavingBoard, NextLeavingStrip } from './Board'

const WINDOW_DAYS = 30

export function OverviewPage() {
  const { t } = useI18n()
  const { date } = useFormat()
  const fin = useFinance()
  const { openTransaction } = useQuickAdd()
  const d = fin.derived

  const board = useMemo(() => {
    if (!d) return null
    const cardDues: CardDueRow[] = d.cardDues
      .filter((c): c is { accountId: string; dueDate: string } => Boolean(c.dueDate))
      .map((c) => {
        const acc = d.accountsById.get(c.accountId)!
        const owed = cardOutstanding(d.balances.get(c.accountId) ?? 0)
        return { accountId: c.accountId, name: acc.name, dueDate: c.dueDate, amount: convertWithLookup(owed, acc.currency, d.reporting, d.lookup) ?? 0 }
      })
    return buildBoard({
      today: d.today,
      startCash: d.summary.accessibleLiquidity,
      events: d.events,
      cardDues,
      nextIncomeDate: d.summary.nextIncome?.date ?? null,
      until: addDays(d.today, WINDOW_DAYS),
    })
  }, [d])

  if (fin.isLoading) return <PageSkeleton />
  if (fin.error || !d || !board) return <ErrorState error={fin.error ?? 'No data'} onRetry={fin.refetch} />

  if (fin.accounts.filter((a) => !a.archived_at).length === 0) {
    return (
      <EmptyState
        icon={Wallet}
        title={t('accounts.emptyTitle')}
        body={t('accounts.emptyBody')}
        action={
          <Button asChild>
            <Link to="/accounts">{t('accounts.add')}</Link>
          </Button>
        }
      />
    )
  }

  const recurringById = new Map(fin.recurring.map((r) => [r.id, r]))
  const record = (row: { event: ExpectedEvent }) => openTransaction({ preset: eventPreset(row.event, recurringById.get(row.event.recurringId), d.today) })
  const payCard = (row: { card: CardDueRow }) => {
    const card = fin.cards.find((c) => c.account_id === row.card.accountId)
    openTransaction({ preset: { mode: 'card_payment', to_account_id: row.card.accountId, account_id: card?.payment_account_id ?? undefined } })
  }
  const fromLabel = (row: BoardRow): string => {
    if (row.type === 'card') {
      const pay = fin.cards.find((c) => c.account_id === row.card.accountId)?.payment_account_id
      return pay ? (d.accountsById.get(pay)?.name ?? '') : ''
    }
    const accId = recurringById.get(row.event.recurringId)?.account_id
    return accId ? (d.accountsById.get(accId)?.name ?? '') : ''
  }
  // The card-before-income warning is shown on its board row instead.
  const otherWarnings = d.summary.warnings.filter((w) => w.type !== 'card_due_before_income')

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <div className="flex items-end justify-between gap-4">
        <h1 className="text-[28px] leading-none font-semibold first-letter:uppercase sm:text-[32px]">{date(d.today, 'long')}</h1>
        <Button onClick={() => openTransaction()} className="hidden lg:inline-flex">
          <Plus className="size-4" />
          {t('transactions.add')}
        </Button>
      </div>

      {otherWarnings.length > 0 && <Alerts warnings={otherWarnings} />}

      {/*
        Two independent stacks on desktop (no grid-area holes). On phones the stacks dissolve
        (display: contents) so the order is: free amount with the next departures, not-recorded,
        leaving, arriving, accounts, month.
      */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_23rem] lg:items-start">
        <div className="contents lg:grid lg:content-start lg:gap-6">
          {board.notRecorded.length > 0 && (
            <div className="order-2 lg:order-none">
              <NotRecorded events={board.notRecorded} onRecord={(e) => record({ event: e })} />
            </div>
          )}
          <div className="order-3 lg:order-none">
            <LeavingBoard rows={board.rows} reporting={d.reporting} fromLabel={fromLabel} onRecord={record} onPayCard={payCard} empty={t('overview.noLeaving')} />
          </div>
          <div className="order-5 lg:order-none">
            <AccountsBoard />
          </div>
        </div>
        <div className="contents lg:grid lg:content-start lg:gap-6">
          <div className="order-1 lg:order-none">
            <Platform rows={board.rows} />
          </div>
          <div className="order-4 lg:order-none">
            <ArrivingBoard rows={board.rows} reporting={d.reporting} onRecord={record} empty={t('overview.noArriving')} />
          </div>
          <div className="order-6 lg:order-none">
            <MonthBoard />
          </div>
        </div>
      </div>
    </div>
  )
}

function NotRecorded({ events, onRecord }: { events: ExpectedEvent[]; onRecord: (e: ExpectedEvent) => void }) {
  const { t } = useI18n()
  const { date } = useFormat()
  return (
    <section className="rounded-[var(--radius)] border border-signal/40 bg-signal-wash px-4 py-3" aria-labelledby="not-recorded">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="not-recorded" className="text-lg font-semibold">
          {t('overview.notRecordedTitle')}
        </h2>
        <p className="text-xs text-muted-foreground">{t('overview.notRecordedBody')}</p>
      </div>
      <ul className="mt-2 flex flex-wrap gap-2">
        {events.map((e) => (
          <li key={`${e.recurringId}|${e.scheduled}`}>
            <Button variant="outline" size="sm" className="bg-card" onClick={() => onRecord(e)}>
              <span className="font-semibold text-signal-ink">{t('overview.record')}</span>
              <span className="board-fig font-semibold uppercase">{date(e.due, 'short')}</span>
              {e.name}
              {e.amountMinor !== null && <Money minor={e.kind === 'income' ? e.amountMinor : -e.amountMinor} currency={e.currency} tone="muted" sign="exceptZero" />}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The arithmetic first, the free amount last: what you can spend never appears without what it is after. */
function Platform({ rows }: { rows: BoardRow[] }) {
  const { t } = useI18n()
  const { date, money } = useFormat()
  const d = useFinance().derived!
  const s = d.summary
  const ccy = d.reporting
  const lines: Array<{ label: string; minor: number; op: '+' | '−' }> = [
    { label: t('overview.accessibleLiquidity'), minor: s.accessibleLiquidity, op: '+' },
    { label: t('overview.cardReserve'), minor: s.cardReserve, op: '−' },
    { label: t('overview.committed'), minor: s.committedBeforeIncome, op: '−' },
    ...(s.reservedSavings > 0 ? [{ label: t('overview.reservedSavings'), minor: s.reservedSavings, op: '−' as const }] : []),
    { label: t('overview.cashBuffer'), minor: s.cashBuffer, op: '−' },
  ]
  const negative = s.availableToSpend < 0
  return (
    <section className="overflow-hidden rounded-[var(--radius)] border border-white/10 bg-board-head text-board-head-foreground" aria-labelledby="platform-title">
      <div className="px-5 pt-4 pb-3">
        <h2 id="platform-title" className="text-lg font-semibold tracking-wide text-signal uppercase">
          {s.nextIncome ? t('overview.freeUntil', { date: date(s.nextIncome.date, 'weekday') }) : t('overview.freeNoIncome')}
        </h2>
        <p className="mt-1 text-xs text-board-head-foreground/70">{t('overview.platformNote')}</p>
      </div>
      <NextLeavingStrip rows={rows} reporting={ccy} />
      <dl className="border-t border-white/10 px-5 py-2 text-sm">
        {lines.map((l) => (
          <div key={l.label} className="grid grid-cols-[1rem_minmax(0,1fr)_auto] items-baseline gap-2 py-1.5">
            <dt className="contents">
              <span className="text-board-head-foreground/60" aria-hidden>
                {l.op}
              </span>
              <span className="text-board-head-foreground/85">{l.label}</span>
            </dt>
            <dd className="board-fig text-base">{money(l.minor, ccy)}</dd>
          </div>
        ))}
      </dl>
      <div className="flex items-end justify-between gap-3 border-t-2 border-signal px-5 pt-3 pb-4">
        <span className="pb-1.5 text-sm font-semibold">{t('overview.availableToSpend')}</span>
        <span className={cn('board-fig text-5xl leading-none font-semibold', negative && 'text-signal')}>{money(s.availableToSpend, ccy)}</span>
      </div>
      {s.excludedLiquidity > 0 && (
        <p className="border-t border-white/10 px-5 py-2.5 text-xs text-board-head-foreground/70">{t('overview.excluded', { amount: money(s.excludedLiquidity, ccy) })}</p>
      )}
    </section>
  )
}

function Alerts({ warnings }: { warnings: SummaryWarning[] }) {
  const { t } = useI18n()
  const { money, date } = useFormat()
  const d = useFinance().derived!
  const text = (w: SummaryWarning): string => {
    switch (w.type) {
      case 'missing_rate':
        return t('warnings.missing_rate', { currency: w.currency })
      case 'card_due_before_income':
        return w.incomeDate
          ? t('warnings.card_due_before_income', { due: date(w.dueDate, 'short'), income: date(w.incomeDate, 'short') })
          : t('warnings.card_due_no_income', { due: date(w.dueDate, 'short') })
      case 'card_unfunded':
        return t('warnings.card_unfunded', { amount: money(w.shortfall, d.reporting) })
      case 'below_buffer':
        return t('warnings.below_buffer', { amount: money(w.shortfall, d.reporting) })
      case 'negative_available':
        return t('warnings.negative_available', { amount: money(w.amount, d.reporting) })
    }
  }
  const unique = warnings.filter((w, i) => w.type !== 'missing_rate' || warnings.findIndex((x) => x.type === 'missing_rate' && x.currency === w.currency) === i)
  return (
    <ul className="grid gap-1.5" aria-label={t('overview.alerts')}>
      {unique.map((w, i) => (
        <li key={i} className="flex items-start gap-3 rounded-[var(--radius)] bg-signal-wash px-4 py-2.5 text-sm">
          <span className="mt-1.5 size-2 shrink-0 bg-signal" aria-hidden />
          {text(w)}
        </li>
      ))}
    </ul>
  )
}

function AccountsBoard() {
  const { t } = useI18n()
  const { money } = useFormat()
  const fin = useFinance()
  const d = fin.derived!
  const accounts = fin.accounts.filter((a) => !a.archived_at)
  const cols = 'grid min-h-13 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-1 py-2 sm:grid-cols-[minmax(0,1fr)_9rem_8rem_7rem]'
  return (
    <BoardFrame
      variant="quiet"
      id="board-accounts"
      title={t('overview.accounts')}
      aside={
        <Link to="/accounts" className="inline-flex min-h-11 items-center gap-1 font-semibold text-foreground hover:underline md:min-h-8">
          {t('nav.accounts')}
          <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      }
    >
      <ul>
        {accounts.map((a) => {
          const bal = d.balances.get(a.id) ?? 0
          const conv = a.currency !== d.reporting ? convertWithLookup(bal, a.currency, d.reporting, d.lookup) : null
          return (
            <li key={a.id} className={cn(cols, 'border-b')}>
              <span className="min-w-0">
                <span className="block truncate font-medium">{a.name}</span>
                <span className="text-xs text-muted-foreground sm:hidden">{t(`accountTypes.${a.type}`)}</span>
              </span>
              <span className="hidden text-sm text-muted-foreground sm:block">{t(`accountTypes.${a.type}`)}</span>
              <Money minor={bal} currency={a.currency} tone={bal < 0 && a.type !== 'credit_card' ? 'negative' : 'none'} className="board-fig text-right text-lg font-semibold" />
              <span className="hidden text-right text-xs text-muted-foreground sm:block">{conv !== null ? `≈ ${money(conv, d.reporting)}` : ''}</span>
            </li>
          )
        })}
        <li className={cn(cols, 'bg-muted/60')}>
          <span className="font-semibold">{t('overview.netPosition')}</span>
          <span className="hidden text-xs text-muted-foreground sm:block">{t('overview.netPositionHint')}</span>
          <Money minor={d.summary.netPosition} currency={d.reporting} tone={d.summary.netPosition < 0 ? 'negative' : 'none'} className="board-fig text-right text-lg font-semibold" />
          <span className="hidden sm:block" />
        </li>
      </ul>
    </BoardFrame>
  )
}

function MonthBoard() {
  const { t } = useI18n()
  const fin = useFinance()
  const d = fin.derived!
  const ccy: CurrencyCode = d.reporting
  const month = periodTotals(fin.transactions, d.accountsById, ccy, d.lookup, `${d.today.slice(0, 8)}01`, d.today)
  return (
    <BoardFrame variant="quiet" id="board-month" title={t('overview.thisMonth')}>
      <dl className="px-1 py-2 text-sm">
        <div className="flex justify-between py-1.5">
          <dt className="text-muted-foreground">{t('overview.income')}</dt>
          <dd>
            <Money minor={month.income} currency={ccy} tone="positive" className="board-fig text-base" />
          </dd>
        </div>
        <div className="flex justify-between py-1.5">
          <dt className="text-muted-foreground">{t('overview.expenses')}</dt>
          <dd>
            <Money minor={month.expenses} currency={ccy} className="board-fig text-base" />
          </dd>
        </div>
        <div className="flex justify-between border-t py-2 font-semibold">
          <dt>{t('overview.net')}</dt>
          <dd>
            <Money minor={month.net} currency={ccy} tone={month.net > 0 ? 'positive' : 'none'} sign="exceptZero" className="board-fig text-base" />
          </dd>
        </div>
      </dl>
    </BoardFrame>
  )
}
