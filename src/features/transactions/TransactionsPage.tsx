import { ArrowLeftRight, Download, Plus, Repeat, Search, Upload } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { NativeSelect } from '@/components/form/fields'
import { BoardFrame } from '@/components/BoardFrame'
import { PageHeader } from '@/components/layout/PageHeader'
import { Money } from '@/components/Money'
import { EmptyState, ErrorState, PageSkeleton } from '@/components/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useQuickAdd } from '@/app/quickAdd'
import { useCategories, useTableMutations } from '@/hooks/useData'
import { useFinance } from '@/hooks/useFinance'
import { useFormat } from '@/hooks/useFormat'
import { useI18n, type TKey } from '@/i18n'
import { categoryLabel } from '@/features/shared/labels'
import { downloadFile } from '@/lib/download'
import { cn } from '@/lib/utils'
import type { Account, Category, Transaction, TxKind } from '@/types/db'
import { refundPreset } from './TransactionForm'
import { mapImportRows, parseCSV, transactionsToCSV, type ImportResult } from './csv'

const KINDS: TxKind[] = ['expense', 'income', 'transfer', 'refund', 'adjustment', 'debt_repayment']

/** Signed amount from the point of view of the listed account (for display). */
function displayAmount(tx: Transaction, accountsById: Map<string, Account>): { minor: number; currency: Account['currency']; tone: 'positive' | 'none' | 'muted' } {
  const acc = accountsById.get(tx.account_id)
  const ccy = acc?.currency ?? tx.currency
  const amt = tx.settled_amount_minor ?? tx.account_amount_minor
  switch (tx.kind) {
    case 'income':
    case 'refund':
      return { minor: amt, currency: ccy, tone: 'positive' }
    case 'expense':
    case 'debt_repayment':
      // Spending is normal, not an alarm: plain ink. Orange is reserved for change and alerts.
      return { minor: -amt, currency: ccy, tone: 'none' }
    case 'adjustment':
      return { minor: amt, currency: ccy, tone: 'muted' }
    case 'transfer':
      return { minor: amt, currency: ccy, tone: 'muted' }
  }
}

export function TransactionsPage() {
  const { t, tDynamic } = useI18n()
  const { date } = useFormat()
  const fin = useFinance()
  const categoriesQ = useCategories()
  const { openTransaction } = useQuickAdd()
  const [q, setQ] = useState('')
  const [kind, setKind] = useState('')
  const [accountId, setAccountId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [importOpen, setImportOpen] = useState(false)

  const categories = useMemo(() => categoriesQ.data ?? [], [categoriesQ.data])
  const accountsById = useMemo(() => new Map(fin.accounts.map((a) => [a.id, a])), [fin.accounts])
  const categoriesById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return fin.transactions
      .filter((tx) => {
        if (kind && (kind === 'card_payment' ? !(tx.kind === 'transfer' && accountsById.get(tx.to_account_id ?? '')?.type === 'credit_card') : tx.kind !== kind)) return false
        if (accountId && tx.account_id !== accountId && tx.to_account_id !== accountId) return false
        if (categoryId && (categoryId === 'none' ? tx.category_id !== null : tx.category_id !== categoryId)) return false
        if (from && tx.date < from) return false
        if (to && tx.date > to) return false
        if (needle) {
          const cat = tx.category_id ? categoriesById.get(tx.category_id) : undefined
          const hay = [tx.merchant, tx.description, tx.notes, tx.tags.join(' '), cat ? categoryLabel(cat, tDynamic) : '', accountsById.get(tx.account_id)?.name]
            .join(' ')
            .toLowerCase()
          if (!hay.includes(needle)) return false
        }
        return true
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at))
  }, [fin.transactions, q, kind, accountId, categoryId, from, to, accountsById, categoriesById, tDynamic])

  const grouped = useMemo(() => {
    const map = new Map<string, Transaction[]>()
    for (const tx of filtered) map.set(tx.date, [...(map.get(tx.date) ?? []), tx])
    return [...map.entries()]
  }, [filtered])

  if (fin.isLoading || categoriesQ.isLoading) return <PageSkeleton />
  if (fin.error) return <ErrorState error={fin.error} onRetry={fin.refetch} />

  const hasFilters = q || kind || accountId || categoryId || from || to
  const clear = () => {
    setQ('')
    setKind('')
    setAccountId('')
    setCategoryId('')
    setFrom('')
    setTo('')
  }

  const exportCsv = () => {
    const csv = transactionsToCSV(filtered, accountsById, categoriesById)
    downloadFile(`finpilot-transactions-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8')
  }

  return (
    <>
      <PageHeader
        title={t('transactions.title')}
        subtitle={t('transactions.subtitle')}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setImportOpen(true)} disabled={fin.accounts.length === 0}>
              <Upload className="size-4" />
              {t('common.import')}
            </Button>
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={filtered.length === 0}>
              <Download className="size-4" />
              {t('common.export')}
            </Button>
            <Button onClick={() => openTransaction()} disabled={fin.accounts.length === 0}>
              <Plus className="size-4" />
              {t('transactions.add')}
            </Button>
          </>
        }
      />

      <Card className="mb-4 gap-3 p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('common.search')} className="pl-9" aria-label={t('common.search')} />
        </div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
          <NativeSelect value={kind} onChange={(e) => setKind(e.target.value)} aria-label={t('common.type')}>
            <option value="">{t('transactions.allKinds')}</option>
            {[...KINDS, 'card_payment' as const].map((k) => (
              <option key={k} value={k}>
                {t(`kinds.${k}` as TKey)}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect value={accountId} onChange={(e) => setAccountId(e.target.value)} aria-label={t('common.account')}>
            <option value="">{t('transactions.allAccounts')}</option>
            {fin.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label={t('common.category')} className="col-span-2 md:col-span-1">
            <option value="">{t('transactions.allCategories')}</option>
            <option value="none">{t('categories.uncategorized')}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {categoryLabel(c, tDynamic)}
              </option>
            ))}
          </NativeSelect>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label={t('common.from')} />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label={t('common.to')} />
        </div>
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>{t('transactions.count', { count: filtered.length })}</span>
          {hasFilters && (
            <button type="button" className="font-medium text-primary hover:underline" onClick={clear}>
              {t('common.clearFilters')}
            </button>
          )}
        </div>
      </Card>

      {fin.transactions.length === 0 ? (
        <EmptyState
          icon={ArrowLeftRight}
          title={t('transactions.emptyTitle')}
          body={t('transactions.emptyBody')}
          action={
            fin.accounts.length > 0 && <Button onClick={() => openTransaction()}>{t('transactions.add')}</Button>
          }
        />
      ) : filtered.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">{t('common.noResults')}</p>
      ) : (
        <BoardFrame title={t('transactions.title')} aside={t('transactions.count', { count: filtered.length })}>
          <div className="board-label hidden h-9 grid-cols-[4.5rem_minmax(0,1fr)_minmax(0,14rem)_9rem] items-center gap-x-4 border-b px-4 text-muted-foreground md:grid" aria-hidden>
            <span>{t('overview.colDate')}</span>
            <span>{t('overview.colItem')}</span>
            <span>{t('common.account')}</span>
            <span className="text-right">{t('overview.colAmount')}</span>
          </div>
          <ul>
            {grouped.map(([day, txs]) =>
              txs.map((tx, i) => (
                <TransactionRow
                  key={tx.id}
                  tx={tx}
                  dateLabel={i === 0 ? date(day, 'short') : null}
                  firstOfDay={i === 0}
                  accountsById={accountsById}
                  categoriesById={categoriesById}
                  onOpen={() => openTransaction({ existing: tx })}
                  onRefund={() => openTransaction({ preset: refundPreset(tx) })}
                />
              )),
            )}
          </ul>
        </BoardFrame>
      )}

      {importOpen && <ImportDialog categories={categories} onClose={() => setImportOpen(false)} />}
    </>
  )
}

function TransactionRow({
  tx,
  dateLabel,
  firstOfDay,
  accountsById,
  categoriesById,
  onOpen,
  onRefund,
}: {
  tx: Transaction
  dateLabel: string | null
  firstOfDay: boolean
  accountsById: Map<string, Account>
  categoriesById: Map<string, Category>
  onOpen: () => void
  onRefund: () => void
}) {
  const { t, tDynamic } = useI18n()
  const { money } = useFormat()
  const acc = accountsById.get(tx.account_id)
  const toAcc = tx.to_account_id ? accountsById.get(tx.to_account_id) : undefined
  const cat = tx.category_id ? categoriesById.get(tx.category_id) : undefined
  const isCardPayment = tx.kind === 'transfer' && toAcc?.type === 'credit_card'
  const d = displayAmount(tx, accountsById)
  const title = tx.merchant || tx.description || (isCardPayment ? t('kinds.card_payment') : t(`kinds.${tx.kind}` as TKey))
  const where = tx.kind === 'transfer' ? `${acc?.name ?? '?'} → ${toAcc?.name ?? '?'}` : (acc?.name ?? '')
  const what = tx.kind === 'transfer' ? (isCardPayment ? t('kinds.card_payment') : t('kinds.transfer')) : cat ? categoryLabel(cat, tDynamic) : t(`kinds.${tx.kind}` as TKey)

  return (
    <li
      className={cn(
        'group relative grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2.5 transition-colors hover:bg-accent md:grid-cols-[4.5rem_minmax(0,1fr)_minmax(0,14rem)_9rem] md:gap-x-4',
        firstOfDay && 'border-t first:border-t-0',
      )}
    >
      <span className="board-fig text-lg leading-none font-semibold uppercase">{dateLabel}</span>
      <button type="button" onClick={onOpen} className="min-w-0 text-left after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-signal">
        <span className="block truncate font-medium">{title}</span>
        <span className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
          <span className="size-2 shrink-0" style={{ backgroundColor: cat?.color ?? 'var(--input)' }} aria-hidden />
          {what}
          <span className="md:hidden">· {where}</span>
          {tx.recurring_id && <Repeat className="size-3" aria-label={t('nav.recurring')} />}
        </span>
      </button>
      <span className="hidden truncate text-sm text-muted-foreground md:block">{where}</span>
      <span className="flex flex-col items-end gap-0.5">
        <Money minor={d.minor} currency={d.currency} tone={d.tone} sign={tx.kind === 'transfer' || tx.kind === 'adjustment' ? 'auto' : 'exceptZero'} className="board-fig text-lg font-semibold" />
        <span className="flex items-center gap-1">
          {tx.currency !== d.currency && <span className="num text-[11px] text-muted-foreground">{money(tx.amount_minor, tx.currency)}</span>}
          {tx.status !== 'posted' && <Badge variant={tx.status === 'disputed' ? 'destructive' : 'secondary'}>{t(`statuses.${tx.status}`)}</Badge>}
        </span>
      </span>
      {tx.kind === 'expense' && tx.status !== 'refunded' && (
        <Button variant="outline" size="sm" className="absolute top-1/2 right-40 z-10 hidden -translate-y-1/2 bg-card text-xs md:group-hover:inline-flex" onClick={onRefund}>
          {t('transactions.refundAction')}
        </Button>
      )}
    </li>
  )
}

function ImportDialog({ categories, onClose }: { categories: Category[]; onClose: () => void }) {
  const { t } = useI18n()
  const fin = useFinance()
  const { insert } = useTableMutations('transactions')
  const fileRef = useRef<HTMLInputElement>(null)
  const [result, setResult] = useState<ImportResult | null>(null)

  const onFile = async (file: File | undefined) => {
    if (!file) return
    if (file.size > 5 * 1024 * 1024) {
      toast.error('File too large (max 5 MB)')
      return
    }
    const text = await file.text()
    setResult(mapImportRows(parseCSV(text), fin.accounts.filter((a) => !a.archived_at), categories))
  }

  const doImport = async () => {
    if (!result || result.valid.length === 0) return
    try {
      for (let i = 0; i < result.valid.length; i += 200) await insert.mutateAsync(result.valid.slice(i, i + 200))
      toast.success(t('transactions.importDone', { count: result.valid.length }))
      onClose()
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('transactions.importTitle')}</DialogTitle>
          <DialogDescription>{t('transactions.importBody')}</DialogDescription>
        </DialogHeader>
        <input ref={fileRef} type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
        <Button variant="outline" onClick={() => fileRef.current?.click()}>
          <Upload className="size-4" />
          {t('transactions.importPick')}
        </Button>
        {result && (
          <div className="grid gap-2 text-sm">
            <p className="font-medium text-positive">{t('transactions.importValid', { count: result.valid.length })}</p>
            {result.errors.length > 0 && (
              <>
                <p className="font-medium text-negative">{t('transactions.importInvalid', { count: result.errors.length })}</p>
                <ul className="max-h-40 overflow-y-auto rounded-md bg-muted p-2 text-xs">
                  {result.errors.slice(0, 50).map((e) => (
                    <li key={e.line}>
                      #{e.line}: {e.message}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={onClose}>
                {t('common.cancel')}
              </Button>
              <Button onClick={doImport} disabled={result.valid.length === 0 || insert.isPending}>
                {t('transactions.importConfirm', { count: result.valid.length })}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
