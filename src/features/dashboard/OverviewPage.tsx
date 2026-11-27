import { AlertTriangle, CheckCircle2, CreditCard, Landmark, Plus, Scale, Wallet } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useQuickAdd } from '@/app/quickAdd'
import { Money } from '@/components/Money'
import { EmptyState, ErrorState, PageSkeleton } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { UpcomingList } from '@/features/recurring/UpcomingList'
import { useProfile } from '@/hooks/useData'
import { useFinance } from '@/hooks/useFinance'
import { useFormat } from '@/hooks/useFormat'
import { useI18n } from '@/i18n'
import { periodTotals } from '@/lib/finance/ledger'
import { addDays } from '@/lib/finance/recurrence'
import type { SummaryWarning } from '@/lib/finance/summary'
import type { CurrencyCode } from '@/lib/money/money'
import { cn } from '@/lib/utils'

export function OverviewPage() {
  const { t } = useI18n()
  const { date, money } = useFormat()
  const fin = useFinance()
  const profile = useProfile().data
  const { openTransaction } = useQuickAdd()

  if (fin.isLoading) return <PageSkeleton />
  if (fin.error || !fin.derived) return <ErrorState error={fin.error ?? 'No data'} onRetry={fin.refetch} />

  const d = fin.derived
  const s = d.summary
  const ccy = d.reporting
  const monthStart = `${d.today.slice(0, 8)}01`
  const month = periodTotals(fin.transactions, d.accountsById, ccy, d.lookup, monthStart, d.today)
  const nextCardDue = d.cardDues.map((c) => c.dueDate).filter((x): x is string => Boolean(x)).sort()[0]
  const upcoming = d.events.filter((e) => e.due <= addDays(d.today, 30)).slice(0, 8)
  const activeAccounts = fin.accounts.filter((a) => !a.archived_at)

  if (activeAccounts.length === 0) {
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

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">{date(d.today, 'long')}</p>
          <h1 className="text-2xl font-semibold tracking-tight">
            {profile?.display_name ? t('overview.greeting', { name: profile.display_name }) : t('overview.greetingAnon')}
          </h1>
        </div>
        <Button onClick={() => openTransaction()} className="hidden lg:inline-flex">
          <Plus className="size-4" />
          {t('transactions.add')}
        </Button>
      </div>

      <AvailableCard />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={Scale} label={t('overview.netPosition')} hint={t('overview.netPositionHint')}>
          <Money minor={s.netPosition} currency={ccy} tone={s.netPosition < 0 ? 'negative' : 'none'} />
        </Kpi>
        <Kpi
          icon={Landmark}
          label={t('overview.liquidity')}
          hint={s.excludedLiquidity > 0 ? t('overview.excluded', { amount: money(s.excludedLiquidity, ccy) }) : undefined}
        >
          <Money minor={s.liquidity} currency={ccy} />
        </Kpi>
        <Kpi icon={CreditCard} label={t('overview.cardOutstanding')} hint={nextCardDue ? t('overview.nextCardPayment', { date: date(nextCardDue, 'short') }) : undefined}>
          <Money minor={s.cardOutstanding} currency={ccy} />
        </Kpi>
        <Card className="gap-2 p-4">
          <p className="text-xs font-medium text-muted-foreground">{t('overview.thisMonth')}</p>
          <dl className="grid gap-1 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">{t('overview.income')}</dt>
              <dd>
                <Money minor={month.income} currency={ccy} tone="positive" />
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">{t('overview.expenses')}</dt>
              <dd>
                <Money minor={month.expenses} currency={ccy} />
              </dd>
            </div>
            <div className="flex justify-between border-t pt-1 font-medium">
              <dt>{t('overview.net')}</dt>
              <dd>
                <Money minor={month.net} currency={ccy} tone="auto" sign="exceptZero" />
              </dd>
            </div>
          </dl>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="gap-2">
          <CardHeader>
            <CardTitle className="text-base">{t('overview.upcoming')}</CardTitle>
          </CardHeader>
          <CardContent>
            <UpcomingList events={upcoming} emptyText={t('overview.upcomingEmpty')} />
            {d.events.length > upcoming.length && (
              <Link to="/recurring" className="mt-2 inline-block text-xs font-medium text-primary hover:underline">
                {t('nav.recurring')} →
              </Link>
            )}
          </CardContent>
        </Card>
        <div className="grid content-start gap-6">
          <AlertsCard warnings={s.warnings} />
          <AccountsCard />
        </div>
      </div>
      <p className="text-center text-xs text-muted-foreground">{t('overview.phase2')}</p>
    </div>
  )
}

function Kpi({ icon: Icon, label, hint, extra, children }: { icon: typeof Wallet; label: string; hint?: string; extra?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card className="gap-1 p-4">
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Icon className="size-3.5" aria-hidden />
        {label}
      </p>
      <p className="text-xl font-semibold tracking-tight">{children}</p>
      {(hint || extra) && (
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          {hint}
          {extra}
        </p>
      )}
    </Card>
  )
}

function AvailableCard() {
  const { t } = useI18n()
  const { date } = useFormat()
  const d = useFinance().derived!
  const s = d.summary
  const ccy = d.reporting
  const rows: Array<{ label: string; minor: number; tone: string }> = [
    { label: t('overview.cardReserve'), minor: s.cardReserve, tone: 'bg-chart-4' },
    { label: t('overview.committed'), minor: s.committedBeforeIncome, tone: 'bg-chart-2' },
    { label: t('overview.reservedSavings'), minor: s.reservedSavings, tone: 'bg-chart-3' },
    { label: t('overview.cashBuffer'), minor: s.cashBuffer, tone: 'bg-chart-5' },
  ].filter((r) => r.minor > 0 || r.label === t('overview.cashBuffer'))
  const base = Math.max(s.accessibleLiquidity, rows.reduce((a, r) => a + r.minor, 0) + Math.max(0, s.availableToSpend), 1)
  const negative = s.availableToSpend < 0

  return (
    <Card className="gap-0 overflow-hidden p-0">
      <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-10">
        <div>
          <p className="text-sm font-medium text-muted-foreground">{t('overview.availableToSpend')}</p>
          <p className={cn('mt-1 text-4xl font-semibold tracking-tight sm:text-5xl', negative && 'text-negative')}>
            <Money minor={s.availableToSpend} currency={ccy} />
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {s.nextIncome ? t('overview.availableUntil', { date: date(s.nextIncome.date, 'weekday') }) : t('overview.availableNoIncome')}
          </p>
          <div className="mt-5 flex h-2.5 w-full overflow-hidden rounded-full bg-muted" role="img" aria-label={t('overview.breakdown')}>
            {rows.map((r) => (
              <div key={r.label} className={r.tone} style={{ width: `${(r.minor / base) * 100}%` }} />
            ))}
            {!negative && <div className="bg-primary" style={{ width: `${(s.availableToSpend / base) * 100}%` }} />}
          </div>
        </div>
        <dl className="grid content-start gap-2 text-sm">
          <dt className="sr-only">{t('overview.breakdown')}</dt>
          <Row label={t('overview.accessibleLiquidity')} minor={s.accessibleLiquidity} ccy={ccy} />
          {rows.map((r) => (
            <Row key={r.label} label={r.label} minor={-r.minor} ccy={ccy} swatch={r.tone} />
          ))}
          <div className="mt-1 flex items-center justify-between border-t pt-2 font-semibold">
            <span className="flex items-center gap-2">
              <span className="size-2.5 rounded-sm bg-primary" aria-hidden />
              {t('overview.availableToSpend')}
            </span>
            <Money minor={s.availableToSpend} currency={ccy} tone={negative ? 'negative' : 'none'} />
          </div>
        </dl>
      </div>
    </Card>
  )
}

function Row({ label, minor, ccy, swatch }: { label: string; minor: number; ccy: CurrencyCode; swatch?: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="flex items-center gap-2 text-muted-foreground">
        <span className={cn('size-2.5 rounded-sm', swatch ?? 'bg-transparent')} aria-hidden />
        {label}
      </span>
      <Money minor={minor} currency={ccy} sign={minor < 0 ? 'always' : 'auto'} />
    </div>
  )
}

function AlertsCard({ warnings }: { warnings: SummaryWarning[] }) {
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
  // De-duplicate missing-rate warnings per currency.
  const unique = warnings.filter((w, i) => w.type !== 'missing_rate' || warnings.findIndex((x) => x.type === 'missing_rate' && x.currency === w.currency) === i)
  const severe = new Set(['card_unfunded', 'negative_available'])
  return (
    <Card className="gap-2">
      <CardHeader>
        <CardTitle className="text-base">{t('overview.alerts')}</CardTitle>
      </CardHeader>
      <CardContent>
        {unique.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CheckCircle2 className="size-4 text-positive" aria-hidden />
            {t('overview.noAlerts')}
          </p>
        ) : (
          <ul className="grid gap-2">
            {unique.map((w, i) => (
              <li key={i} className={cn('flex gap-2 rounded-md px-3 py-2 text-sm', severe.has(w.type) ? 'bg-destructive/10' : 'bg-warning/10')}>
                <AlertTriangle className={cn('mt-0.5 size-4 shrink-0', severe.has(w.type) ? 'text-destructive' : 'text-warning')} aria-hidden />
                {text(w)}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

function AccountsCard() {
  const { t } = useI18n()
  const fin = useFinance()
  const d = fin.derived!
  const accounts = fin.accounts.filter((a) => !a.archived_at)
  return (
    <Card className="gap-2">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base">{t('overview.accounts')}</CardTitle>
        <Link to="/accounts" className="text-xs font-medium text-primary hover:underline">
          {t('nav.accounts')} →
        </Link>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {accounts.map((a) => {
            const bal = d.balances.get(a.id) ?? 0
            return (
              <li key={a.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 truncate">
                  {a.name}
                  <span className="ml-1.5 text-xs text-muted-foreground">{t(`accountTypes.${a.type}`)}</span>
                </span>
                <Money minor={bal} currency={a.currency} tone={bal < 0 ? 'negative' : 'none'} className="font-medium" />
              </li>
            )
          })}
        </ul>
      </CardContent>
    </Card>
  )
}
