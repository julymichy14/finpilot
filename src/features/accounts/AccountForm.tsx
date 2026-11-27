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
import { useAccounts, useSettings, useTableMutations } from '@/hooks/useData'
import { useFormat } from '@/hooks/useFormat'
import { useI18n } from '@/i18n'
import { isValidISODate, todayISO } from '@/lib/finance/recurrence'
import { CURRENCIES, minorToDecimalString, parseAmount, type CurrencyCode } from '@/lib/money/money'
import type { Account, AccountType, CreditCard } from '@/types/db'

const TYPES: AccountType[] = ['bank', 'cash', 'credit_card', 'savings']

const optionalAmount = (v: string, ccy: CurrencyCode) => (v.trim() === '' ? null : parseAmount(v, ccy))

export function AccountForm({
  existing,
  card,
  onDone,
  onCancel,
}: {
  existing?: Account
  card?: CreditCard
  onDone: () => void
  onCancel?: () => void
}) {
  const { t } = useI18n()
  const { money } = useFormat()
  const settings = useSettings().data
  const accounts = useAccounts().data ?? []
  const accountMut = useTableMutations('accounts')
  const cardMut = useTableMutations('credit_cards')
  const reporting = settings?.reporting_currency ?? 'EUR'
  const [saving, setSaving] = useState(false)

  const day = z.string().refine((v) => v === '' || (/^\d{1,2}$/.test(v) && Number(v) >= 1 && Number(v) <= 31), t('validation.dayRange'))
  const country = z.string().trim().toUpperCase().refine((v) => v === '' || /^[A-Z]{2}$/.test(v), t('validation.countryCode'))
  const schema = z
    .object({
      name: z.string().trim().min(1, t('validation.nameRequired')).max(80),
      type: z.enum(['bank', 'cash', 'credit_card', 'savings']),
      currency: z.enum(CURRENCIES),
      institution: z.string().trim().max(80),
      country,
      opening: z.string(),
      opening_date: z.string().refine(isValidISODate, t('common.requiredField')),
      include_in_available: z.boolean(),
      is_emergency_fund: z.boolean(),
      notes: z.string().max(1000),
      issuing_country: country,
      credit_limit: z.string(),
      personal_limit: z.string(),
      statement_day: day,
      payment_day: day,
      next_payment_date: z.string().refine((v) => v === '' || isValidISODate(v), t('common.requiredField')),
      payment_account_id: z.string(),
      pays_in_full: z.boolean(),
    })
    .superRefine((v, ctx) => {
      if (parseAmount(v.opening || '0', v.currency) === null) ctx.addIssue({ code: 'custom', path: ['opening'], message: t('common.invalidAmount') })
      for (const k of ['credit_limit', 'personal_limit'] as const) {
        const a = optionalAmount(v[k], v.currency)
        if (v[k].trim() !== '' && (a === null || a <= 0)) ctx.addIssue({ code: 'custom', path: [k], message: t('validation.positive') })
      }
    })
  type Values = z.infer<typeof schema>

  const isCard = (existing?.type ?? 'bank') === 'credit_card'
  const openingDisplay = existing
    ? minorToDecimalString(isCard ? -existing.opening_balance_minor : existing.opening_balance_minor, existing.currency)
    : ''

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: existing?.name ?? '',
      type: existing?.type ?? 'bank',
      currency: existing?.currency ?? reporting,
      institution: existing?.institution ?? '',
      country: existing?.country ?? '',
      opening: openingDisplay,
      opening_date: existing?.opening_balance_date ?? todayISO(),
      include_in_available: existing?.include_in_available ?? true,
      is_emergency_fund: existing?.is_emergency_fund ?? false,
      notes: existing?.notes ?? '',
      issuing_country: card?.issuing_country ?? '',
      credit_limit: card?.credit_limit_minor ? minorToDecimalString(card.credit_limit_minor, existing?.currency ?? 'EUR') : '',
      personal_limit: card?.personal_limit_minor ? minorToDecimalString(card.personal_limit_minor, existing?.currency ?? 'EUR') : '',
      statement_day: card?.statement_day?.toString() ?? '',
      payment_day: card?.payment_day?.toString() ?? '',
      next_payment_date: card?.next_payment_date ?? '',
      payment_account_id: card?.payment_account_id ?? '',
      pays_in_full: card?.pays_in_full ?? true,
    },
  })
  const { register, handleSubmit, setValue, formState } = form
  const errors = formState.errors
  const v = useWatch({ control: form.control }) as Values
  const openingMinor = parseAmount(v.opening || '0', v.currency)

  const onSubmit = handleSubmit(async (values) => {
    setSaving(true)
    const entered = parseAmount(values.opening || '0', values.currency) ?? 0
    // Credit cards store what is owed as a negative balance (a liability).
    const opening = values.type === 'credit_card' ? -entered : entered
    const accountRow = {
      name: values.name.trim(),
      type: values.type,
      currency: values.currency,
      institution: values.institution.trim() || null,
      country: values.country || null,
      opening_balance_minor: opening,
      opening_balance_date: values.opening_date,
      include_in_available: values.type === 'credit_card' ? false : values.include_in_available,
      is_emergency_fund: values.type === 'savings' && values.is_emergency_fund,
      sort_order: existing?.sort_order ?? accounts.length,
      notes: values.notes.trim() || null,
      archived_at: existing?.archived_at ?? null,
    }
    const cardRow = {
      issuing_country: values.issuing_country || null,
      credit_limit_minor: optionalAmount(values.credit_limit, values.currency),
      personal_limit_minor: optionalAmount(values.personal_limit, values.currency),
      statement_day: values.statement_day ? Number(values.statement_day) : null,
      payment_day: values.payment_day ? Number(values.payment_day) : null,
      next_payment_date: values.next_payment_date || null,
      payment_account_id: values.payment_account_id || null,
      pays_in_full: values.pays_in_full,
    }
    let createdId: string | null = null
    try {
      let accountId = existing?.id
      if (existing) await accountMut.update.mutateAsync({ id: existing.id, patch: accountRow })
      else {
        const [created] = await accountMut.insert.mutateAsync([accountRow])
        accountId = created!.id
        createdId = accountId
      }
      if (values.type === 'credit_card' && accountId) {
        if (card) await cardMut.update.mutateAsync({ id: card.id, patch: cardRow })
        else await cardMut.insert.mutateAsync([{ account_id: accountId, ...cardRow }])
      }
      toast.success(t('common.saved'))
      onDone()
    } catch (e) {
      // Keep account + card consistent: roll back a freshly created account if the card failed.
      if (createdId) await accountMut.remove.mutateAsync(createdId).catch(() => undefined)
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  })

  const cardType = v.type === 'credit_card'
  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('common.name')} error={errors.name?.message} htmlFor="acc-name">
          <Input id="acc-name" autoComplete="off" {...register('name')} />
        </Field>
        <Field label={t('common.type')} htmlFor="acc-type">
          <NativeSelect id="acc-type" disabled={Boolean(existing)} {...register('type')}>
            {TYPES.map((ty) => (
              <option key={ty} value={ty}>
                {t(`accountTypes.${ty}`)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={t('common.currency')} htmlFor="acc-ccy">
          <NativeSelect
            id="acc-ccy"
            {...register('currency', {
              onChange: (e) => {
                if (!existing) setValue('include_in_available', e.target.value === reporting)
              },
            })}
          >
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={t('accounts.institution')} htmlFor="acc-inst">
          <Input id="acc-inst" autoComplete="off" placeholder={t('common.optional')} {...register('institution')} />
        </Field>
        <Field
          label={cardType ? t('accounts.amountOwed') : t('accounts.openingBalance')}
          error={errors.opening?.message}
          hint={openingMinor !== null && v.opening ? `${t('common.preview')}: ${money(openingMinor, v.currency)}` : undefined}
          htmlFor="acc-opening"
        >
          <Input id="acc-opening" inputMode="decimal" autoComplete="off" className="num" placeholder="0,00" {...register('opening')} />
        </Field>
        <Field label={t('accounts.openingDate')} error={errors.opening_date?.message} htmlFor="acc-date">
          <Input id="acc-date" type="date" {...register('opening_date')} />
        </Field>
      </div>

      {!cardType && (
        <div className="grid gap-3 rounded-md border p-3">
          <label className="flex items-start justify-between gap-4 text-sm">
            <span>
              <span className="font-medium">{t('accounts.includeInAvailable')}</span>
              <span className="block text-xs text-muted-foreground">{t('accounts.includeInAvailableHint')}</span>
            </span>
            <Switch aria-label={t('accounts.includeInAvailable')} checked={v.include_in_available} onCheckedChange={(c) => setValue('include_in_available', c)} />
          </label>
          {v.type === 'savings' && (
            <label className="flex items-center justify-between gap-4 text-sm font-medium">
              {t('accounts.emergencyFund')}
              <Switch aria-label={t('accounts.emergencyFund')} checked={v.is_emergency_fund} onCheckedChange={(c) => setValue('is_emergency_fund', c)} />
            </label>
          )}
        </div>
      )}

      {cardType && (
        <fieldset className="grid gap-4 rounded-md border p-3">
          <legend className="px-1 text-sm font-medium">{t('creditCard.details')}</legend>
          <p className="text-xs text-muted-foreground">{t('creditCard.creditNote')}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('creditCard.creditLimit')} error={errors.credit_limit?.message} hint={t('creditCard.limitNote')} htmlFor="cc-limit">
              <Input id="cc-limit" inputMode="decimal" className="num" placeholder={t('common.optional')} {...register('credit_limit')} />
            </Field>
            <Field label={t('creditCard.personalLimit')} error={errors.personal_limit?.message} htmlFor="cc-plimit">
              <Input id="cc-plimit" inputMode="decimal" className="num" placeholder={t('common.optional')} {...register('personal_limit')} />
            </Field>
            <Field label={t('creditCard.statementDay')} error={errors.statement_day?.message} htmlFor="cc-sday">
              <Input id="cc-sday" inputMode="numeric" placeholder="1–31" {...register('statement_day')} />
            </Field>
            <Field label={t('creditCard.paymentDay')} error={errors.payment_day?.message} htmlFor="cc-pday">
              <Input id="cc-pday" inputMode="numeric" placeholder="1–31" {...register('payment_day')} />
            </Field>
            <Field label={t('creditCard.nextPaymentDate')} error={errors.next_payment_date?.message} htmlFor="cc-next">
              <Input id="cc-next" type="date" {...register('next_payment_date')} />
            </Field>
            <Field label={t('creditCard.paymentAccount')} htmlFor="cc-from">
              <NativeSelect id="cc-from" {...register('payment_account_id')}>
                <option value="">—</option>
                {accounts
                  .filter((a) => a.type !== 'credit_card' && !a.archived_at)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </NativeSelect>
            </Field>
            <Field label={t('creditCard.issuingCountry')} error={errors.issuing_country?.message} htmlFor="cc-country">
              <Input id="cc-country" maxLength={2} className="uppercase" placeholder="DE" {...register('issuing_country')} />
            </Field>
            <label className="flex items-center justify-between gap-4 self-end pb-2 text-sm font-medium">
              {t('creditCard.paysInFull')}
              <Switch aria-label={t('creditCard.paysInFull')} checked={v.pays_in_full} onCheckedChange={(c) => setValue('pays_in_full', c)} />
            </label>
          </div>
        </fieldset>
      )}

      <Field label={t('common.notes')} htmlFor="acc-notes">
        <Textarea id="acc-notes" rows={2} {...register('notes')} />
      </Field>

      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
        )}
        <Button type="submit" disabled={saving}>
          {saving ? t('common.saving') : t('common.save')}
        </Button>
      </div>
    </form>
  )
}
