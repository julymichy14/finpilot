import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useMemo, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { Field, NativeSelect } from '@/components/form/fields'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useCategories, useTableMutations } from '@/hooks/useData'
import { useFinance } from '@/hooks/useFinance'
import { useFormat } from '@/hooks/useFormat'
import { useI18n, type TKey } from '@/i18n'
import { cardOutstanding } from '@/lib/finance/ledger'
import { isValidISODate, todayISO } from '@/lib/finance/recurrence'
import { convertMinor, CURRENCIES, isValidRate, minorToDecimalString, parseAmount, type CurrencyCode } from '@/lib/money/money'
import { cn } from '@/lib/utils'
import type { DataError } from '@/services/data/store'
import type { Account, Insert, PaymentMethod, Transaction } from '@/types/db'
import { categoryLabel } from '@/features/shared/labels'

export type TxMode = 'expense' | 'income' | 'transfer' | 'card_payment' | 'refund' | 'adjustment'

export interface TxPreset {
  mode?: TxMode
  account_id?: string
  to_account_id?: string
  amount?: string
  currency?: CurrencyCode
  date?: string
  category_id?: string | null
  merchant?: string
  description?: string
  recurring_id?: string
  occurrence_date?: string
  refund_of_id?: string
}

const PAYMENT_METHODS: PaymentMethod[] = ['debit_card', 'credit_card', 'bank_transfer', 'direct_debit', 'cash', 'paypal', 'other']

function modeOf(tx: Transaction, accountsById: Map<string, Account>): TxMode {
  if (tx.kind === 'transfer') return accountsById.get(tx.to_account_id ?? '')?.type === 'credit_card' ? 'card_payment' : 'transfer'
  if (tx.kind === 'debt_repayment') return 'expense'
  return tx.kind
}

function defaultPaymentMethod(account: Account | undefined, mode: TxMode): PaymentMethod | '' {
  if (!account) return ''
  if (account.type === 'credit_card') return 'credit_card'
  if (account.type === 'cash') return 'cash'
  return mode === 'expense' ? 'debit_card' : 'bank_transfer'
}

const decimal = (minor: number | null | undefined, ccy: CurrencyCode) => (minor === null || minor === undefined ? '' : minorToDecimalString(minor, ccy))

/** Prefill for recording a refund of an expense (keeps the original for audit, marks it refunded on save). */
export function refundPreset(tx: Transaction): TxPreset {
  return {
    mode: 'refund',
    account_id: tx.account_id,
    currency: tx.currency,
    category_id: tx.category_id,
    merchant: tx.merchant ?? undefined,
    refund_of_id: tx.id,
  }
}

export function TransactionForm({
  existing,
  preset,
  onDone,
  onRefund,
}: {
  existing?: Transaction
  preset?: TxPreset
  onDone: () => void
  onRefund?: (tx: Transaction) => void
}) {
  const { t, tDynamic } = useI18n()
  const { money } = useFormat()
  const fin = useFinance()
  const categories = useCategories().data ?? []
  const { insert, update, remove } = useTableMutations('transactions')
  const [confirmDelete, setConfirmDelete] = useState(false)

  const activeAccounts = fin.accounts.filter((a) => !a.archived_at || a.id === existing?.account_id || a.id === existing?.to_account_id)
  const accountsById = useMemo(() => new Map(fin.accounts.map((a) => [a.id, a])), [fin.accounts])
  const cards = activeAccounts.filter((a) => a.type === 'credit_card')
  const nonCards = activeAccounts.filter((a) => a.type !== 'credit_card')
  const lookup = fin.derived?.lookup

  const initialMode: TxMode = existing ? modeOf(existing, accountsById) : (preset?.mode ?? 'expense')
  const firstAccount = initialMode === 'card_payment' ? nonCards[0] : activeAccounts[0]
  const initialAccount = existing ? accountsById.get(existing.account_id) : preset?.account_id ? accountsById.get(preset.account_id) : firstAccount

  const schema = useMemo(
    () =>
      z
        .object({
          mode: z.enum(['expense', 'income', 'transfer', 'card_payment', 'refund', 'adjustment']),
          date: z.string().refine(isValidISODate, t('common.requiredField')),
          account_id: z.string().min(1, t('common.requiredField')),
          to_account_id: z.string(),
          amount: z.string(),
          currency: z.enum(CURRENCIES),
          fx_rate: z.string(),
          to_amount: z.string(),
          settled_amount: z.string(),
          category_id: z.string(),
          payment_method: z.string(),
          merchant: z.string().max(120),
          description: z.string().max(500),
          tags: z.string().max(300),
          notes: z.string().max(2000),
          tax_relevant: z.boolean(),
          tax_year: z.string(),
          status: z.enum(['pending', 'posted', 'refunded', 'disputed']),
        })
        .superRefine((v, ctx) => {
          const acc = accountsById.get(v.account_id)
          const amt = parseAmount(v.amount, v.currency)
          if (amt === null || (v.mode !== 'adjustment' && amt <= 0) || amt === 0) {
            ctx.addIssue({ code: 'custom', path: ['amount'], message: t('common.invalidAmount') })
          }
          const isTransfer = v.mode === 'transfer' || v.mode === 'card_payment'
          if (isTransfer) {
            if (!v.to_account_id) ctx.addIssue({ code: 'custom', path: ['to_account_id'], message: t('common.requiredField') })
            else if (v.to_account_id === v.account_id) ctx.addIssue({ code: 'custom', path: ['to_account_id'], message: t('transactions.sameAccount') })
            const to = accountsById.get(v.to_account_id)
            if (to && acc && to.currency !== acc.currency) {
              const ta = parseAmount(v.to_amount, to.currency)
              if (ta === null || ta <= 0) ctx.addIssue({ code: 'custom', path: ['to_amount'], message: t('common.invalidAmount') })
            }
          }
          if (acc && v.currency !== acc.currency && !isValidRate(v.fx_rate)) {
            ctx.addIssue({ code: 'custom', path: ['fx_rate'], message: t('transactions.rateRequired') })
          }
          if (v.settled_amount && acc) {
            const s = parseAmount(v.settled_amount, acc.currency)
            if (s === null || s <= 0) ctx.addIssue({ code: 'custom', path: ['settled_amount'], message: t('common.invalidAmount') })
          }
        }),
    [accountsById, t],
  )
  type Values = z.infer<typeof schema>

  const defaults: Values = existing
    ? {
        mode: initialMode,
        date: existing.date,
        account_id: existing.account_id,
        to_account_id: existing.to_account_id ?? '',
        amount: decimal(existing.amount_minor, existing.currency),
        currency: existing.currency,
        fx_rate: existing.fx_rate ?? '',
        to_amount: existing.to_account_id ? decimal(existing.to_amount_minor, accountsById.get(existing.to_account_id)?.currency ?? 'EUR') : '',
        settled_amount: decimal(existing.settled_amount_minor, accountsById.get(existing.account_id)?.currency ?? existing.currency),
        category_id: existing.category_id ?? '',
        payment_method: existing.payment_method ?? '',
        merchant: existing.merchant ?? '',
        description: existing.description ?? '',
        tags: existing.tags.join(', '),
        notes: existing.notes ?? '',
        tax_relevant: existing.tax_relevant,
        tax_year: existing.tax_year?.toString() ?? '',
        status: existing.status,
      }
    : {
        mode: initialMode,
        date: preset?.date ?? todayISO(),
        account_id: initialAccount?.id ?? '',
        to_account_id: preset?.to_account_id ?? (initialMode === 'card_payment' ? (cards[0]?.id ?? '') : ''),
        amount: preset?.amount ?? '',
        currency: preset?.currency ?? initialAccount?.currency ?? 'EUR',
        fx_rate: '',
        to_amount: '',
        settled_amount: '',
        category_id: preset?.category_id ?? '',
        payment_method: defaultPaymentMethod(initialAccount, initialMode),
        merchant: preset?.merchant ?? '',
        description: preset?.description ?? '',
        tags: '',
        notes: '',
        tax_relevant: false,
        tax_year: '',
        status: 'posted',
      }

  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: defaults })
  const { register, setValue, getValues, handleSubmit, formState } = form
  const errors = formState.errors
  const v = useWatch({ control: form.control }) as Values

  const account = accountsById.get(v.account_id)
  const toAccount = accountsById.get(v.to_account_id)
  const isTransfer = v.mode === 'transfer' || v.mode === 'card_payment'
  const accountCurrency: CurrencyCode = account?.currency ?? v.currency
  const needsFx = !isTransfer && v.mode !== 'adjustment' && v.currency !== accountCurrency
  const needsToAmount = isTransfer && toAccount && account && toAccount.currency !== account.currency
  const amountMinor = parseAmount(v.amount, v.currency)
  const accountAmountPreview =
    amountMinor !== null && needsFx && isValidRate(v.fx_rate) ? convertMinor(amountMinor, v.fx_rate, v.currency, accountCurrency) : null

  // Keep the currency aligned with the account for transfers/adjustments; offer it as default otherwise.
  useEffect(() => {
    if (!account) return
    if (isTransfer || v.mode === 'adjustment') {
      if (getValues('currency') !== account.currency) setValue('currency', account.currency)
    }
  }, [account, isTransfer, v.mode, getValues, setValue])

  // Prefill the exchange rate from stored rates when needed.
  useEffect(() => {
    if (needsFx && lookup && !getValues('fx_rate')) {
      const rate = lookup.get(v.currency, accountCurrency, v.date)
      if (rate) setValue('fx_rate', rate)
    }
  }, [needsFx, lookup, v.currency, accountCurrency, v.date, getValues, setValue])

  // Card payment: suggest the outstanding balance.
  useEffect(() => {
    if (existing || v.mode !== 'card_payment' || !toAccount || getValues('amount')) return
    const owed = cardOutstanding(fin.derived?.balances.get(toAccount.id) ?? 0)
    if (owed > 0 && account && toAccount.currency === account.currency) setValue('amount', minorToDecimalString(owed, toAccount.currency))
  }, [existing, v.mode, toAccount, account, fin.derived, getValues, setValue])

  const switchMode = (mode: TxMode) => {
    setValue('mode', mode)
    const accs = mode === 'card_payment' ? nonCards : activeAccounts
    let acc = accountsById.get(getValues('account_id'))
    if (!acc || !accs.includes(acc)) {
      acc = accs[0]
      setValue('account_id', acc?.id ?? '')
    }
    if (mode === 'card_payment') setValue('to_account_id', cards[0]?.id ?? '')
    else if (mode !== 'transfer') setValue('to_account_id', '')
    setValue('payment_method', defaultPaymentMethod(acc, mode))
    setValue('category_id', '')
  }

  const onAccountChange = (id: string) => {
    const acc = accountsById.get(id)
    setValue('account_id', id, { shouldValidate: formState.isSubmitted })
    if (acc) {
      setValue('currency', acc.currency)
      setValue('fx_rate', '')
      setValue('payment_method', defaultPaymentMethod(acc, getValues('mode')))
    }
  }

  const onSubmit = handleSubmit(async (values) => {
    const acc = accountsById.get(values.account_id)!
    const amount = parseAmount(values.amount, values.currency)!
    const fx = values.currency !== acc.currency && values.mode !== 'adjustment'
    const accountAmount = fx ? convertMinor(amount, values.fx_rate, values.currency, acc.currency) : amount
    const transfer = values.mode === 'transfer' || values.mode === 'card_payment'
    const to = transfer ? accountsById.get(values.to_account_id) : undefined
    const toAmount = to ? (to.currency === acc.currency ? accountAmount : parseAmount(values.to_amount, to.currency)) : null
    const hasCategory = values.mode === 'expense' || values.mode === 'income' || values.mode === 'refund'
    const payload: Insert<'transactions'> = {
      kind: values.mode === 'card_payment' ? 'transfer' : existing?.kind === 'debt_repayment' ? 'debt_repayment' : values.mode,
      status: values.status,
      date: values.date,
      account_id: acc.id,
      to_account_id: to?.id ?? null,
      amount_minor: amount,
      currency: values.currency,
      fx_rate: fx ? values.fx_rate.trim() : null,
      fx_date: fx ? values.date : null,
      account_amount_minor: accountAmount,
      to_amount_minor: toAmount,
      settled_amount_minor: fx && values.settled_amount ? parseAmount(values.settled_amount, acc.currency) : null,
      category_id: hasCategory && values.category_id ? values.category_id : null,
      payment_method: (values.payment_method || null) as PaymentMethod | null,
      merchant: values.merchant.trim() || null,
      description: values.description.trim() || null,
      tags: values.tags.split(',').map((s) => s.trim()).filter(Boolean),
      notes: values.notes.trim() || null,
      tax_relevant: values.tax_relevant,
      tax_year: values.tax_relevant && values.tax_year ? Number(values.tax_year) : null,
      tax_category: existing?.tax_category ?? null,
      receipt_path: existing?.receipt_path ?? null,
      recurring_id: existing?.recurring_id ?? preset?.recurring_id ?? null,
      occurrence_date: existing?.occurrence_date ?? preset?.occurrence_date ?? null,
      debt_id: existing?.debt_id ?? null,
      debt_installment_id: existing?.debt_installment_id ?? null,
      principal_minor: existing?.principal_minor ?? null,
      interest_minor: existing?.interest_minor ?? null,
      refund_of_id: existing?.refund_of_id ?? preset?.refund_of_id ?? null,
      credit_card_statement_id: existing?.credit_card_statement_id ?? null,
    }
    try {
      if (existing) await update.mutateAsync({ id: existing.id, patch: payload })
      else {
        await insert.mutateAsync([payload])
        if (preset?.refund_of_id) await update.mutateAsync({ id: preset.refund_of_id, patch: { status: 'refunded' } })
      }
      toast.success(t('common.saved'))
      onDone()
    } catch (e) {
      const err = e as DataError
      toast.error(err.code === '23505' ? t('transactions.duplicateOccurrence') : err.message)
    }
  })

  const onDelete = async () => {
    if (!existing) return
    try {
      await remove.mutateAsync(existing.id)
      toast.success(t('common.deleted'))
      onDone()
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  const modes: TxMode[] = existing?.kind === 'adjustment' ? ['adjustment'] : ['expense', 'income', 'transfer', 'card_payment', 'refund']
  const catKind = v.mode === 'income' ? 'income' : 'expense'
  const sourceAccounts = v.mode === 'card_payment' ? nonCards : activeAccounts
  const hint: TKey | null =
    v.mode === 'card_payment'
      ? 'transactions.cardPaymentHint'
      : v.mode === 'transfer'
        ? 'transactions.transferHint'
        : v.mode === 'expense' && account?.type === 'credit_card'
          ? 'transactions.cardPurchaseHint'
          : null

  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      {modes.length > 1 && (
        <div role="radiogroup" aria-label={t('common.type')} className="flex flex-wrap gap-1 rounded-lg bg-muted p-1">
          {modes.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={v.mode === m}
              onClick={() => switchMode(m)}
              disabled={m === 'card_payment' && cards.length === 0}
              title={m === 'card_payment' && cards.length === 0 ? t('transactions.noCards') : undefined}
              className={cn(
                'flex-1 rounded-md px-2.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors disabled:opacity-40',
                v.mode === m ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {t(`kinds.${m}` as TKey)}
            </button>
          ))}
        </div>
      )}
      {hint && <p className="rounded-md bg-accent px-3 py-2 text-xs text-accent-foreground">{t(hint)}</p>}

      <div className="grid gap-4 sm:grid-cols-[1fr_7rem]">
        <Field label={t('common.amount')} error={errors.amount?.message} htmlFor="tx-amount">
          <Input id="tx-amount" inputMode="decimal" autoComplete="off" placeholder="0,00" className="num text-lg" {...register('amount')} />
        </Field>
        <Field label={t('common.currency')} htmlFor="tx-currency">
          <NativeSelect id="tx-currency" disabled={isTransfer || v.mode === 'adjustment'} {...register('currency')}>
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </NativeSelect>
        </Field>
      </div>
      {amountMinor !== null && amountMinor !== 0 && (
        <p className="-mt-2 text-xs text-muted-foreground">
          {t('common.preview')}: <span className="num font-medium text-foreground">{money(amountMinor, v.currency)}</span>
        </p>
      )}

      {needsFx && (
        <div className="grid gap-4 rounded-md border p-3 sm:grid-cols-2">
          <Field label={t('transactions.fxRate')} hint={t('transactions.fxRateHint', { from: v.currency, to: accountCurrency })} error={errors.fx_rate?.message} htmlFor="tx-fx">
            <Input id="tx-fx" inputMode="decimal" className="num" {...register('fx_rate')} />
          </Field>
          <Field label={t('transactions.accountAmount')} htmlFor="tx-acc-amt">
            <div id="tx-acc-amt" className="num flex h-9 items-center text-sm font-medium">
              {accountAmountPreview !== null ? money(accountAmountPreview, accountCurrency) : '—'}
            </div>
          </Field>
          <Field label={t('transactions.settledAmount')} hint={t('transactions.settledHint')} error={errors.settled_amount?.message} className="sm:col-span-2" htmlFor="tx-settled">
            <Input id="tx-settled" inputMode="decimal" className="num" placeholder={t('common.optional')} {...register('settled_amount')} />
          </Field>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={isTransfer ? t('transactions.fromAccount') : t('common.account')} error={errors.account_id?.message} htmlFor="tx-account">
          <NativeSelect id="tx-account" value={v.account_id} onChange={(e) => onAccountChange(e.target.value)} disabled={v.mode === 'adjustment'}>
            {sourceAccounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {a.currency}
              </option>
            ))}
          </NativeSelect>
        </Field>
        {isTransfer ? (
          <Field label={v.mode === 'card_payment' ? t('transactions.toCard') : t('transactions.toAccount')} error={errors.to_account_id?.message} htmlFor="tx-to">
            <NativeSelect id="tx-to" {...register('to_account_id')}>
              <option value="">—</option>
              {(v.mode === 'card_payment' ? cards : activeAccounts.filter((a) => a.id !== v.account_id)).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} · {a.currency}
                </option>
              ))}
            </NativeSelect>
          </Field>
        ) : (
          <Field label={t('common.date')} error={errors.date?.message} htmlFor="tx-date">
            <Input id="tx-date" type="date" {...register('date')} />
          </Field>
        )}
      </div>

      {isTransfer && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('common.date')} error={errors.date?.message} htmlFor="tx-date2">
            <Input id="tx-date2" type="date" {...register('date')} />
          </Field>
          {needsToAmount && (
            <Field label={`${t('transactions.toAmount')} (${toAccount?.currency})`} error={errors.to_amount?.message} htmlFor="tx-to-amt">
              <Input id="tx-to-amt" inputMode="decimal" className="num" {...register('to_amount')} />
            </Field>
          )}
        </div>
      )}

      {(v.mode === 'expense' || v.mode === 'income' || v.mode === 'refund') && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('common.category')} htmlFor="tx-cat">
            <NativeSelect id="tx-cat" {...register('category_id')}>
              <option value="">{t('categories.uncategorized')}</option>
              {categories
                .filter((c) => c.kind === catKind && !c.archived_at)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {categoryLabel(c, tDynamic)}
                  </option>
                ))}
            </NativeSelect>
          </Field>
          <Field label={t('transactions.merchant')} htmlFor="tx-merchant">
            <Input id="tx-merchant" autoComplete="off" {...register('merchant')} />
          </Field>
        </div>
      )}

      <Field label={t('common.description')} htmlFor="tx-desc">
        <Input id="tx-desc" autoComplete="off" {...register('description')} />
      </Field>

      <details className="group rounded-md border px-3 py-2 open:pb-3">
        <summary className="cursor-pointer text-sm font-medium text-muted-foreground select-none">{t('transactions.moreDetails')}</summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <Field label={t('transactions.paymentMethod')} htmlFor="tx-pm">
            <NativeSelect id="tx-pm" {...register('payment_method')}>
              <option value="">—</option>
              {PAYMENT_METHODS.map((p) => (
                <option key={p} value={p}>
                  {t(`paymentMethods.${p}` as TKey)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label={t('common.status')} htmlFor="tx-status">
            <NativeSelect id="tx-status" {...register('status')}>
              {(['posted', 'pending', 'disputed', 'refunded'] as const).map((s) => (
                <option key={s} value={s}>
                  {t(`statuses.${s}`)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label={t('transactions.tags')} hint={t('transactions.tagsHint')} className="sm:col-span-2" htmlFor="tx-tags">
            <Input id="tx-tags" autoComplete="off" {...register('tags')} />
          </Field>
          <Field label={t('common.notes')} className="sm:col-span-2" htmlFor="tx-notes">
            <Textarea id="tx-notes" rows={2} {...register('notes')} />
          </Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <Checkbox aria-label={t('transactions.taxRelevant')} checked={v.tax_relevant} onCheckedChange={(c) => setValue('tax_relevant', c === true)} />
            {t('transactions.taxRelevant')}
          </label>
          {v.tax_relevant && (
            <Field label={t('transactions.taxYear')} htmlFor="tx-taxyear">
              <Input id="tx-taxyear" inputMode="numeric" placeholder={v.date.slice(0, 4)} {...register('tax_year')} />
            </Field>
          )}
        </div>
      </details>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex gap-1">
          {existing && onRefund && existing.kind === 'expense' && existing.status !== 'refunded' && (
            <Button type="button" variant="ghost" size="sm" onClick={() => onRefund(existing)}>
              {t('transactions.refundAction')}
            </Button>
          )}
          {existing &&
            (confirmDelete ? (
              <Button type="button" variant="destructive" size="sm" onClick={onDelete} disabled={remove.isPending}>
                {t('common.confirmDelete')}
              </Button>
            ) : (
              <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => setConfirmDelete(true)}>
                {t('common.delete')}
              </Button>
            ))}
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onDone}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" disabled={formState.isSubmitting}>
            {formState.isSubmitting ? t('common.saving') : t('common.save')}
          </Button>
        </div>
      </div>
    </form>
  )
}
