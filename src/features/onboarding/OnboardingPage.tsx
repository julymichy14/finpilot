import { Check, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Logo } from '@/components/layout/Logo'
import { Money } from '@/components/Money'
import { PageSkeleton } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { AccountForm } from '@/features/accounts/AccountForm'
import { RecurringForm } from '@/features/recurring/RecurringForm'
import { RecurringSection } from '@/features/recurring/RecurringPage'
import { PreferencesForm } from '@/features/settings/PreferencesForm'
import { RatesEditor } from '@/features/settings/RatesEditor'
import { useUpdateSettings } from '@/hooks/useData'
import { useFinance } from '@/hooks/useFinance'
import { useI18n } from '@/i18n'
import type { CurrencyCode } from '@/lib/money/money'
import { cn } from '@/lib/utils'
import type { Account, RecurringTransaction } from '@/types/db'

type Step = 'profile' | 'accounts' | 'income' | 'bills' | 'rates' | 'review'

export function OnboardingPage() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const fin = useFinance()
  const updateSettings = useUpdateSettings()
  const [step, setStep] = useState<Step>('profile')

  const currencies = useMemo(() => {
    const set = new Set<CurrencyCode>([fin.settings?.reporting_currency ?? 'EUR'])
    fin.accounts.forEach((a) => set.add(a.currency))
    fin.recurring.forEach((r) => set.add(r.currency))
    return [...set]
  }, [fin.accounts, fin.recurring, fin.settings])

  if (fin.isLoading || !fin.settings) return <PageSkeleton />

  const steps: Step[] = ['profile', 'accounts', 'income', 'bills', 'rates', 'review']
  const idx = steps.indexOf(step)
  const go = (delta: number) => setStep(steps[Math.max(0, Math.min(steps.length - 1, idx + delta))]!)
  const canContinue = step !== 'accounts' || fin.accounts.length > 0

  const finish = async () => {
    try {
      await updateSettings.mutateAsync({ onboarding_completed_at: new Date().toISOString() })
      navigate('/', { replace: true })
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  return (
    <div className="min-h-dvh bg-muted/40">
      <div className="mx-auto grid max-w-3xl gap-6 px-4 py-8 sm:py-12">
        <div className="flex items-center gap-2.5">
          <Logo />
          <div>
            <h1 className="text-xl font-semibold tracking-tight">{t('onboarding.title')}</h1>
            <p className="text-sm text-muted-foreground">{t('onboarding.subtitle')}</p>
          </div>
        </div>

        <ol className="flex gap-1 overflow-x-auto pb-1" aria-label="Progress">
          {steps.map((s, i) => (
            <li key={s} className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => (i <= idx || fin.accounts.length > 0 ? setStep(s) : undefined)}
                className="grid w-full gap-1.5 text-left"
                aria-current={s === step ? 'step' : undefined}
              >
                <span className={cn('h-1 rounded-full', i <= idx ? 'bg-primary' : 'bg-border')} />
                <span className={cn('truncate text-xs', s === step ? 'font-medium text-foreground' : 'text-muted-foreground')}>
                  {t(`onboarding.steps.${s}`)}
                </span>
              </button>
            </li>
          ))}
        </ol>

        <Card>
          {step === 'profile' && (
            <>
              <CardHeader>
                <CardTitle>{t('onboarding.steps.profile')}</CardTitle>
                <CardDescription>{t('onboarding.profileIntro')}</CardDescription>
              </CardHeader>
              <CardContent>
                <PreferencesForm onSaved={() => go(1)} submitLabel={t('common.next')} />
              </CardContent>
            </>
          )}
          {step === 'accounts' && <AccountsStep />}
          {step === 'income' && <RecurringStep kind="income" />}
          {step === 'bills' && <RecurringStep kind="expense" />}
          {step === 'rates' && (
            <>
              <CardHeader>
                <CardTitle>{t('onboarding.steps.rates')}</CardTitle>
                <CardDescription>{currencies.length > 1 ? t('onboarding.ratesIntro') : t('onboarding.ratesNone')}</CardDescription>
              </CardHeader>
              {currencies.length > 1 && (
                <CardContent>
                  <RatesEditor suggestPairs={currencies} />
                </CardContent>
              )}
            </>
          )}
          {step === 'review' && <ReviewStep />}
        </Card>

        {step !== 'profile' && (
          <div className="flex items-center justify-between">
            <Button variant="ghost" onClick={() => go(-1)}>
              {t('common.back')}
            </Button>
            {step === 'review' ? (
              <Button onClick={finish} disabled={updateSettings.isPending}>
                <Check className="size-4" />
                {t('onboarding.finish')}
              </Button>
            ) : (
              <div className="flex items-center gap-3">
                {!canContinue && <span className="text-xs text-muted-foreground">{t('onboarding.needOneAccount')}</span>}
                <Button onClick={() => go(1)} disabled={!canContinue}>
                  {t('common.next')}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function AccountsStep() {
  const { t } = useI18n()
  const fin = useFinance()
  const [editing, setEditing] = useState<{ account?: Account } | null>(null)
  const cardsByAccount = new Map(fin.cards.map((c) => [c.account_id, c]))
  return (
    <>
      <CardHeader>
        <CardTitle>{t('onboarding.steps.accounts')}</CardTitle>
        <CardDescription>{t('onboarding.accountsIntro')}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {fin.accounts.length === 0 ? (
          <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">{t('onboarding.empty')}</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {fin.accounts.map((a) => (
              <li key={a.id}>
                <button type="button" onClick={() => setEditing({ account: a })} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/40">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{a.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {t(`accountTypes.${a.type}`)} · {a.currency}
                    </span>
                  </span>
                  <Money minor={a.opening_balance_minor} currency={a.currency} tone={a.opening_balance_minor < 0 ? 'negative' : 'none'} className="text-sm font-medium" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <Button variant="outline" onClick={() => setEditing({})} className="w-fit">
          <Plus className="size-4" />
          {t('accounts.add')}
        </Button>
      </CardContent>
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing?.account ? t('accounts.editTitle') : t('accounts.newTitle')}</DialogTitle>
            <DialogDescription>{t('onboarding.accountsIntro')}</DialogDescription>
          </DialogHeader>
          {editing && (
            <AccountForm
              existing={editing.account}
              card={editing.account ? cardsByAccount.get(editing.account.id) : undefined}
              onDone={() => setEditing(null)}
              onCancel={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}

function RecurringStep({ kind }: { kind: 'income' | 'expense' }) {
  const { t } = useI18n()
  const fin = useFinance()
  const [editing, setEditing] = useState<{ existing?: RecurringTransaction } | null>(null)
  const items = fin.recurring.filter((r) => r.kind === kind)
  return (
    <>
      <CardHeader>
        <CardTitle>{kind === 'income' ? t('onboarding.steps.income') : t('onboarding.steps.bills')}</CardTitle>
        <CardDescription>{kind === 'income' ? t('onboarding.incomeIntro') : t('onboarding.billsIntro')}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <RecurringSection title={kind === 'income' ? t('recurring.incomeSection') : t('recurring.billsSection')} items={items} empty={t('onboarding.empty')} onEdit={(r) => setEditing({ existing: r })} />
        <Button variant="outline" onClick={() => setEditing({})} className="w-fit">
          <Plus className="size-4" />
          {kind === 'income' ? t('recurring.addIncome') : t('recurring.addBill')}
        </Button>
      </CardContent>
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing?.existing ? t('recurring.edit') : kind === 'income' ? t('recurring.newIncome') : t('recurring.newBill')}</DialogTitle>
            <DialogDescription className="sr-only">{t('recurring.subtitle')}</DialogDescription>
          </DialogHeader>
          {editing && <RecurringForm kind={kind} existing={editing.existing} onDone={() => setEditing(null)} onCancel={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
    </>
  )
}

function ReviewStep() {
  const { t } = useI18n()
  const fin = useFinance()
  const s = fin.derived?.summary
  const ccy = fin.derived?.reporting ?? 'EUR'
  return (
    <>
      <CardHeader>
        <CardTitle>{t('onboarding.steps.review')}</CardTitle>
        <CardDescription>{t('onboarding.reviewIntro')}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <Stat label={t('nav.accounts')} value={String(fin.accounts.length)} />
          <Stat label={t('recurring.incomeSection')} value={String(fin.recurring.filter((r) => r.kind === 'income').length)} />
          <Stat label={t('recurring.billsSection')} value={String(fin.recurring.filter((r) => r.kind === 'expense').length)} />
          <Stat label={t('settings.rates')} value={String(fin.rates.length)} />
        </dl>
        {s && (
          <dl className="grid gap-2 rounded-lg border p-4 text-sm">
            <ReviewRow label={t('overview.accessibleLiquidity')} minor={s.accessibleLiquidity} ccy={ccy} />
            <ReviewRow label={t('overview.cardReserve')} minor={-s.cardReserve} ccy={ccy} />
            <ReviewRow label={t('overview.committed')} minor={-s.committedBeforeIncome} ccy={ccy} />
            <ReviewRow label={t('overview.cashBuffer')} minor={-s.cashBuffer} ccy={ccy} />
            <div className="flex justify-between border-t pt-2 font-semibold">
              <dt>{t('overview.availableToSpend')}</dt>
              <dd>
                <Money minor={s.availableToSpend} currency={ccy} tone={s.availableToSpend < 0 ? 'negative' : 'none'} />
              </dd>
            </div>
            <ReviewRow label={t('overview.netPosition')} minor={s.netPosition} ccy={ccy} />
          </dl>
        )}
      </CardContent>
    </>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-muted px-3 py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="num text-lg font-semibold">{value}</dd>
    </div>
  )
}

function ReviewRow({ label, minor, ccy }: { label: string; minor: number; ccy: CurrencyCode }) {
  return (
    <div className="flex justify-between">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>
        <Money minor={minor} currency={ccy} sign={minor < 0 ? 'always' : 'auto'} />
      </dd>
    </div>
  )
}
