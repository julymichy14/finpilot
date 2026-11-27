import { Archive, ArchiveRestore, History, MoreHorizontal, Pencil, Plus, Scale, Wallet } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Field } from '@/components/form/fields'
import { PageHeader } from '@/components/layout/PageHeader'
import { Money } from '@/components/Money'
import { EmptyState, ErrorState, PageSkeleton } from '@/components/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { Switch } from '@/components/ui/switch'
import { useTable, useTableMutations } from '@/hooks/useData'
import { useFinance } from '@/hooks/useFinance'
import { useFormat } from '@/hooks/useFormat'
import { useI18n } from '@/i18n'
import { convertWithLookup } from '@/lib/currency/rates'
import { cardOutstanding } from '@/lib/finance/ledger'
import { todayISO } from '@/lib/finance/recurrence'
import { parseAmount } from '@/lib/money/money'
import type { Account, AccountType, CreditCard } from '@/types/db'
import { AccountForm } from './AccountForm'

const ORDER: AccountType[] = ['bank', 'cash', 'savings', 'credit_card']

export function AccountsPage() {
  const { t } = useI18n()
  const fin = useFinance()
  const { update } = useTableMutations('accounts')
  const [showArchived, setShowArchived] = useState(false)
  const [editing, setEditing] = useState<{ account?: Account } | null>(null)
  const [reconciling, setReconciling] = useState<Account | null>(null)
  const [history, setHistory] = useState<Account | null>(null)

  if (fin.isLoading) return <PageSkeleton />
  if (fin.error) return <ErrorState error={fin.error} onRetry={fin.refetch} />

  const visible = fin.accounts.filter((a) => showArchived || !a.archived_at)
  const cardsByAccount = new Map(fin.cards.map((c) => [c.account_id, c]))

  const setArchived = async (a: Account, archived: boolean) => {
    try {
      await update.mutateAsync({ id: a.id, patch: { archived_at: archived ? new Date().toISOString() : null } })
      toast.success(t('common.saved'))
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  return (
    <>
      <PageHeader
        title={t('accounts.title')}
        subtitle={t('accounts.subtitle')}
        actions={
          <>
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <Switch aria-label={t('common.showArchived')} checked={showArchived} onCheckedChange={setShowArchived} />
              {t('common.showArchived')}
            </label>
            <Button onClick={() => setEditing({})}>
              <Plus className="size-4" />
              {t('accounts.add')}
            </Button>
          </>
        }
      />

      {visible.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title={t('accounts.emptyTitle')}
          body={t('accounts.emptyBody')}
          action={<Button onClick={() => setEditing({})}>{t('accounts.add')}</Button>}
        />
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
          {ORDER.map((type) => {
            const list = visible.filter((a) => a.type === type)
            if (list.length === 0) return null
            return (
              <section key={type} aria-labelledby={`acc-${type}`}>
                <h2 id={`acc-${type}`} className="mb-3 text-sm font-medium text-muted-foreground">
                  {t(`accountTypesPlural.${type}`)}
                </h2>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {list.map((a) => (
                    <AccountCard
                      key={a.id}
                      account={a}
                      card={cardsByAccount.get(a.id)}
                      onEdit={() => setEditing({ account: a })}
                      onReconcile={() => setReconciling(a)}
                      onHistory={() => setHistory(a)}
                      onArchive={(v) => setArchived(a, v)}
                    />
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      )}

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

      {reconciling && <ReconcileDialog account={reconciling} onClose={() => setReconciling(null)} />}
      {history && <HistoryDialog account={history} onClose={() => setHistory(null)} />}
    </>
  )
}

function AccountCard({
  account,
  card,
  onEdit,
  onReconcile,
  onHistory,
  onArchive,
}: {
  account: Account
  card?: CreditCard
  onEdit: () => void
  onReconcile: () => void
  onHistory: () => void
  onArchive: (archived: boolean) => void
}) {
  const { t } = useI18n()
  const { money, date } = useFormat()
  const fin = useFinance()
  const d = fin.derived
  const balance = d?.balances.get(account.id) ?? 0
  const isCard = account.type === 'credit_card'
  const owed = cardOutstanding(balance)
  const reporting = d?.reporting ?? 'EUR'
  const converted = account.currency !== reporting && d ? convertWithLookup(isCard ? owed : balance, account.currency, reporting, d.lookup) : null
  const due = d?.cardDues.find((c) => c.accountId === account.id)?.dueDate
  const utilization = card?.credit_limit_minor ? Math.min(100, Math.round((owed / card.credit_limit_minor) * 100)) : null

  return (
    <Card className="gap-0 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-medium">{account.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {[account.institution, account.currency, account.country].filter(Boolean).join(' · ')}
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="-mt-1 -mr-2 size-8" aria-label={t('common.edit')}>
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onEdit}>
              <Pencil className="size-4" />
              {t('common.edit')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onReconcile} disabled={Boolean(account.archived_at)}>
              <Scale className="size-4" />
              {t('accounts.reconcile')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onHistory}>
              <History className="size-4" />
              {t('common.history')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onArchive(!account.archived_at)}>
              {account.archived_at ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
              {account.archived_at ? t('common.unarchive') : t('common.archive')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="mt-4">
        <p className="text-xs text-muted-foreground">{isCard ? (balance > 0 ? t('accounts.inCredit') : t('accounts.owed')) : t('accounts.balance')}</p>
        <p className="text-2xl font-semibold tracking-tight">
          <Money minor={isCard ? (balance > 0 ? balance : owed) : balance} currency={account.currency} tone={!isCard && balance < 0 ? 'negative' : 'none'} />
        </p>
        {account.currency !== reporting && (
          <p className="num text-xs text-muted-foreground">
            {converted !== null ? t('accounts.converted', { amount: money(converted, reporting) }) : t('accounts.missingRate', { currency: account.currency })}
          </p>
        )}
      </div>

      {isCard && (
        <div className="mt-3 grid gap-2 text-xs">
          {due && (
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t('creditCard.nextPayment')}</span>
              <span className="num font-medium">{date(due)}</span>
            </div>
          )}
          {utilization !== null && (
            <div className="grid gap-1">
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t('creditCard.utilization')}</span>
                <span className="num">{utilization}%</span>
              </div>
              <Progress value={utilization} aria-label={t('creditCard.utilization')} />
            </div>
          )}
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-1.5">
        {account.archived_at && <Badge variant="secondary">{t('accounts.archived')}</Badge>}
        {account.is_emergency_fund && <Badge variant="outline">{t('accounts.emergency')}</Badge>}
        {!isCard && !account.is_emergency_fund && (!account.include_in_available || (account.currency !== reporting && !fin.settings?.count_foreign_in_available)) && (
          <Badge variant="outline">{t('accounts.excluded')}</Badge>
        )}
      </div>
    </Card>
  )
}

function ReconcileDialog({ account, onClose }: { account: Account; onClose: () => void }) {
  const { t } = useI18n()
  const { money } = useFormat()
  const fin = useFinance()
  const { insert } = useTableMutations('transactions')
  const isCard = account.type === 'credit_card'
  const calculated = fin.derived?.balances.get(account.id) ?? 0
  const [actual, setActual] = useState('')
  const [dateValue, setDateValue] = useState(todayISO())
  const entered = parseAmount(actual, account.currency)
  const actualSigned = entered === null ? null : isCard ? -entered : entered
  const diff = actualSigned === null ? null : actualSigned - calculated

  const save = async () => {
    if (diff === null) return
    if (diff === 0) {
      toast.info(t('accounts.alreadyReconciled'))
      onClose()
      return
    }
    try {
      await insert.mutateAsync([
        {
          kind: 'adjustment', status: 'posted', date: dateValue, account_id: account.id, to_account_id: null,
          amount_minor: diff, currency: account.currency, fx_rate: null, fx_date: null, account_amount_minor: diff,
          to_amount_minor: null, settled_amount_minor: null, category_id: null, payment_method: null, merchant: null,
          description: t('accounts.adjustmentNote'), tags: [], notes: null, tax_relevant: false, tax_year: null,
          tax_category: null, receipt_path: null, recurring_id: null, occurrence_date: null, debt_id: null,
          debt_installment_id: null, principal_minor: null, interest_minor: null, refund_of_id: null, credit_card_statement_id: null,
        },
      ])
      toast.success(t('common.saved'))
      onClose()
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t('accounts.reconcileTitle')} · {account.name}
          </DialogTitle>
          <DialogDescription>{t('accounts.reconcileBody')}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="flex justify-between rounded-md bg-muted px-3 py-2 text-sm">
            <span className="text-muted-foreground">{t('accounts.calculated')}</span>
            <Money minor={isCard ? cardOutstanding(calculated) : calculated} currency={account.currency} className="font-medium" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={isCard ? t('accounts.actualOwed') : t('accounts.actual')} htmlFor="rec-actual">
              <Input id="rec-actual" inputMode="decimal" className="num" value={actual} onChange={(e) => setActual(e.target.value)} autoFocus />
            </Field>
            <Field label={t('common.date')} htmlFor="rec-date">
              <Input id="rec-date" type="date" value={dateValue} onChange={(e) => setDateValue(e.target.value)} />
            </Field>
          </div>
          {diff !== null && (
            <p className="text-sm">
              {t('accounts.difference')}:{' '}
              <span className="num font-medium">{diff === 0 ? t('accounts.alreadyReconciled') : money(diff, account.currency, { signDisplay: 'always' })}</span>
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button onClick={save} disabled={diff === null || insert.isPending}>
              {t('accounts.reconcile')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function HistoryDialog({ account, onClose }: { account: Account; onClose: () => void }) {
  const { t, locale } = useI18n()
  const logs = useTable('audit_logs')
  const fin = useFinance()
  const txIds = new Set(fin.transactions.filter((x) => x.account_id === account.id || x.to_account_id === account.id).map((x) => x.id))
  const entries = (logs.data ?? [])
    .filter((l) => l.record_id === account.id || (l.table_name === 'transactions' && (txIds.has(l.record_id) || (l.old_data as { account_id?: string } | null)?.account_id === account.id)))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 100)
  const label = { insert: t('accounts.auditInsert'), update: t('accounts.auditUpdate'), delete: t('accounts.auditDelete') }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {t('accounts.historyTitle')} · {account.name}
          </DialogTitle>
          <DialogDescription className="sr-only">{t('accounts.historyTitle')}</DialogDescription>
        </DialogHeader>
        {logs.isLoading ? null : entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('accounts.historyEmpty')}</p>
        ) : (
          <ol className="grid gap-2">
            {entries.map((l) => {
              const row = (l.new_data ?? l.old_data ?? {}) as { kind?: string; description?: string; date?: string }
              return (
                <li key={l.id} className="flex items-baseline justify-between gap-3 border-b pb-2 text-sm last:border-0">
                  <span>
                    <span className="font-medium">{label[l.action]}</span>{' '}
                    <span className="text-muted-foreground">
                      {l.table_name === 'transactions' ? `${row.kind ?? ''}${row.description ? ` · ${row.description}` : ''}${row.date ? ` · ${row.date}` : ''}` : t('common.account')}
                    </span>
                  </span>
                  <time className="num shrink-0 text-xs text-muted-foreground" dateTime={l.created_at}>
                    {new Date(l.created_at).toLocaleString(locale === 'es' ? 'es-ES' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' })}
                  </time>
                </li>
              )
            })}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  )
}
