import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { Field, NativeSelect } from '@/components/form/fields'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { categoryLabel } from '@/features/shared/labels'
import { useAccounts, useCategories, useSettings, useTableMutations } from '@/hooks/useData'
import { useFormat } from '@/hooks/useFormat'
import { useI18n, type TKey } from '@/i18n'
import { isValidISODate, todayISO } from '@/lib/finance/recurrence'
import { CURRENCIES, minorToDecimalString, parseAmount } from '@/lib/money/money'
import type { Frequency, PaymentMethod, RecurringTransaction, Reliability } from '@/types/db'

const FREQUENCIES: Frequency[] = ['monthly', 'weekly', 'biweekly', 'quarterly', 'yearly', 'once']
const RELIABILITY: Reliability[] = ['confirmed', 'expected', 'uncertain']
const PAYMENT_METHODS: PaymentMethod[] = ['direct_debit', 'bank_transfer', 'credit_card', 'debit_card', 'cash', 'paypal', 'other']

export function RecurringForm({
  kind,
  existing,
  onDone,
  onCancel,
}: {
  kind: 'income' | 'expense'
  existing?: RecurringTransaction
  onDone: () => void
  onCancel?: () => void
}) {
  const { t, tDynamic } = useI18n()
  const { money } = useFormat()
  const accounts = (useAccounts().data ?? []).filter((a) => !a.archived_at || a.id === existing?.account_id)
  const categories = (useCategories().data ?? []).filter((c) => c.kind === kind && !c.archived_at)
  const reporting = useSettings().data?.reporting_currency ?? 'EUR'
  const { insert, update, remove } = useTableMutations('recurring_transactions')
  const [confirmDelete, setConfirmDelete] = useState(false)

  const schema = z
    .object({
      name: z.string().trim().min(1, t('validation.nameRequired')).max(80),
      amount: z.string(),
      currency: z.enum(CURRENCIES),
      account_id: z.string(),
      category_id: z.string(),
      payment_method: z.string(),
      frequency: z.enum(['once', 'weekly', 'biweekly', 'monthly', 'quarterly', 'yearly']),
      day_of_month: z.string(),
      start_date: z.string().refine(isValidISODate, t('common.requiredField')),
      end_date: z.string().refine((v) => v === '' || isValidISODate(v), t('common.requiredField')),
      reliability: z.enum(['confirmed', 'expected', 'uncertain']),
      is_active: z.boolean(),
      notes: z.string().max(1000),
    })
    .superRefine((v, ctx) => {
      if (v.amount.trim() !== '' || kind === 'income') {
        const a = parseAmount(v.amount, v.currency)
        if (a === null || a <= 0) ctx.addIssue({ code: 'custom', path: ['amount'], message: t('common.invalidAmount') })
      }
      if (['monthly', 'quarterly', 'yearly'].includes(v.frequency) && v.day_of_month !== '') {
        const d = Number(v.day_of_month)
        if (!Number.isInteger(d) || d < 1 || d > 31) ctx.addIssue({ code: 'custom', path: ['day_of_month'], message: t('validation.dayRange') })
      }
      if (v.end_date && v.end_date < v.start_date) ctx.addIssue({ code: 'custom', path: ['end_date'], message: t('common.requiredField') })
    })
  type Values = z.infer<typeof schema>

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: existing?.name ?? '',
      amount: existing?.amount_minor ? minorToDecimalString(existing.amount_minor, existing.currency) : '',
      currency: existing?.currency ?? reporting,
      account_id: existing?.account_id ?? accounts.find((a) => a.type === 'bank')?.id ?? accounts[0]?.id ?? '',
      category_id: existing?.category_id ?? '',
      payment_method: existing?.payment_method ?? (kind === 'income' ? 'bank_transfer' : ''),
      frequency: existing?.frequency ?? 'monthly',
      day_of_month: existing?.day_of_month?.toString() ?? '',
      start_date: existing?.start_date ?? todayISO(),
      end_date: existing?.end_date ?? '',
      reliability: existing?.reliability ?? (kind === 'income' ? 'expected' : 'confirmed'),
      is_active: existing?.is_active ?? true,
      notes: existing?.notes ?? '',
    },
  })
  const { register, handleSubmit, setValue, formState } = form
  const errors = formState.errors
  const v = useWatch({ control: form.control }) as Values
  const amountMinor = parseAmount(v.amount, v.currency)
  const monthlyish = ['monthly', 'quarterly', 'yearly'].includes(v.frequency)

  const onSubmit = handleSubmit(async (values) => {
    const acc = accounts.find((a) => a.id === values.account_id)
    const row = {
      kind,
      name: values.name.trim(),
      amount_minor: values.amount.trim() ? parseAmount(values.amount, values.currency) : null,
      currency: values.currency,
      account_id: values.account_id || null,
      to_account_id: null,
      category_id: values.category_id || null,
      payment_method: (values.payment_method || (acc?.type === 'credit_card' ? 'credit_card' : null)) as PaymentMethod | null,
      frequency: values.frequency,
      interval_count: existing?.interval_count ?? 1,
      day_of_month: monthlyish && values.day_of_month ? Number(values.day_of_month) : null,
      weekday: null,
      start_date: values.start_date,
      end_date: values.end_date || null,
      reliability: values.reliability,
      is_active: values.is_active,
      notes: values.notes.trim() || null,
    }
    try {
      if (existing) await update.mutateAsync({ id: existing.id, patch: row })
      else await insert.mutateAsync([row])
      toast.success(t('common.saved'))
      onDone()
    } catch (e) {
      toast.error((e as Error).message)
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

  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      <Field label={t('common.name')} error={errors.name?.message} htmlFor="rec-name">
        <Input id="rec-name" autoComplete="off" {...register('name')} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-[1fr_7rem]">
        <Field
          label={t('common.amount')}
          error={errors.amount?.message}
          hint={amountMinor !== null && v.amount ? `${t('common.preview')}: ${money(amountMinor, v.currency)}` : kind === 'expense' ? t('recurring.unknownAmount') + ` (${t('common.optional')})` : undefined}
          htmlFor="rec-amount"
        >
          <Input id="rec-amount" inputMode="decimal" className="num" placeholder="0,00" {...register('amount')} />
        </Field>
        <Field label={t('common.currency')} htmlFor="rec-ccy">
          <NativeSelect id="rec-ccy" {...register('currency')}>
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </NativeSelect>
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('recurring.frequency')} htmlFor="rec-freq">
          <NativeSelect id="rec-freq" {...register('frequency')}>
            {FREQUENCIES.map((f) => (
              <option key={f} value={f}>
                {t(`frequencies.${f}`)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        {monthlyish ? (
          <Field label={t('recurring.dayOfMonth')} error={errors.day_of_month?.message} htmlFor="rec-day">
            <Input id="rec-day" inputMode="numeric" placeholder="1–31" {...register('day_of_month')} />
          </Field>
        ) : (
          <div className="hidden sm:block" />
        )}
        <Field label={v.frequency === 'once' ? t('common.date') : t('recurring.startDate')} error={errors.start_date?.message} htmlFor="rec-start">
          <Input id="rec-start" type="date" {...register('start_date')} />
        </Field>
        {v.frequency !== 'once' && (
          <Field label={`${t('recurring.endDate')} (${t('common.optional')})`} error={errors.end_date?.message} htmlFor="rec-end">
            <Input id="rec-end" type="date" {...register('end_date')} />
          </Field>
        )}
        <Field label={kind === 'income' ? t('transactions.toAccount') : t('recurring.paidVia')} htmlFor="rec-acc">
          <NativeSelect id="rec-acc" {...register('account_id')}>
            <option value="">—</option>
            {accounts
              .filter((a) => kind === 'expense' || a.type !== 'credit_card')
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} · {a.currency}
                </option>
              ))}
          </NativeSelect>
        </Field>
        <Field label={t('common.category')} htmlFor="rec-cat">
          <NativeSelect id="rec-cat" {...register('category_id')}>
            <option value="">{t('categories.uncategorized')}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {categoryLabel(c, tDynamic)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        {kind === 'expense' && (
          <Field label={t('transactions.paymentMethod')} htmlFor="rec-pm">
            <NativeSelect id="rec-pm" {...register('payment_method')}>
              <option value="">—</option>
              {PAYMENT_METHODS.map((p) => (
                <option key={p} value={p}>
                  {t(`paymentMethods.${p}` as TKey)}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}
        <Field label={t('recurring.reliability')} htmlFor="rec-rel">
          <NativeSelect id="rec-rel" {...register('reliability')}>
            {RELIABILITY.map((r) => (
              <option key={r} value={r}>
                {t(`reliability.${r}`)}
              </option>
            ))}
          </NativeSelect>
        </Field>
      </div>
      <label className="flex items-center justify-between gap-4 rounded-md border p-3 text-sm font-medium">
        {t('recurring.active')}
        <Switch aria-label={t('recurring.active')} checked={v.is_active} onCheckedChange={(c) => setValue('is_active', c)} />
      </label>
      <Field label={t('common.notes')} htmlFor="rec-notes">
        <Textarea id="rec-notes" rows={2} {...register('notes')} />
      </Field>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          {existing &&
            (confirmDelete ? (
              <Button type="button" variant="destructive" size="sm" onClick={onDelete}>
                {t('common.confirmDelete')}
              </Button>
            ) : (
              <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => setConfirmDelete(true)}>
                {t('common.delete')}
              </Button>
            ))}
        </div>
        <div className="flex gap-2">
          {onCancel && (
            <Button type="button" variant="outline" onClick={onCancel}>
              {t('common.cancel')}
            </Button>
          )}
          <Button type="submit" disabled={formState.isSubmitting}>
            {formState.isSubmitting ? t('common.saving') : t('common.save')}
          </Button>
        </div>
      </div>
    </form>
  )
}
