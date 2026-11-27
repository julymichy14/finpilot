import { useState } from 'react'
import { toast } from 'sonner'
import { useTheme } from '@/app/theme'
import { Field, NativeSelect } from '@/components/form/fields'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { useProfile, useSettings, useUpdateProfile, useUpdateSettings } from '@/hooks/useData'
import { useFormat } from '@/hooks/useFormat'
import { useI18n } from '@/i18n'
import { CURRENCIES, minorToDecimalString, parseAmount, type CurrencyCode } from '@/lib/money/money'
import type { Locale, MonthEndRule, ThemePref, WeekendRule } from '@/types/db'

export function PreferencesForm({ onSaved, submitLabel, showTheme = true }: { onSaved?: () => void; submitLabel?: string; showTheme?: boolean }) {
  const { t, setLocale } = useI18n()
  const { money } = useFormat()
  const { setTheme } = useTheme()
  const settings = useSettings().data
  const profile = useProfile().data
  const updateSettings = useUpdateSettings()
  const updateProfile = useUpdateProfile()

  const [name, setName] = useState(profile?.display_name ?? '')
  const [locale, setLoc] = useState<Locale>(settings?.locale ?? 'en')
  const [theme, setThemePref] = useState<ThemePref>(settings?.theme ?? 'system')
  const [reporting, setReporting] = useState<CurrencyCode>(settings?.reporting_currency ?? 'EUR')
  const [buffer, setBuffer] = useState(settings ? minorToDecimalString(settings.cash_buffer_minor, settings.reporting_currency) : '500')
  const [monthEnd, setMonthEnd] = useState<MonthEndRule>(settings?.month_end_rule ?? 'last_day')
  const [weekend, setWeekend] = useState<WeekendRule>(settings?.weekend_rule ?? 'none')
  const [countForeign, setCountForeign] = useState(settings?.count_foreign_in_available ?? false)
  const bufferMinor = parseAmount(buffer, reporting)
  const bufferError = bufferMinor === null || bufferMinor < 0

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (bufferError) return
    try {
      await updateProfile.mutateAsync(name.trim().slice(0, 80) || null)
      await updateSettings.mutateAsync({
        locale,
        theme,
        reporting_currency: reporting,
        cash_buffer_minor: bufferMinor,
        month_end_rule: monthEnd,
        weekend_rule: weekend,
        count_foreign_in_available: countForeign,
      })
      setLocale(locale)
      setTheme(theme)
      toast.success(t('common.saved'))
      onSaved?.()
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  return (
    <form onSubmit={save} className="grid gap-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('onboarding.displayName')} htmlFor="pref-name">
          <Input id="pref-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" maxLength={80} />
        </Field>
        <Field label={t('onboarding.language')} htmlFor="pref-lang">
          <NativeSelect id="pref-lang" value={locale} onChange={(e) => setLoc(e.target.value as Locale)}>
            <option value="en">English</option>
            <option value="es">Español</option>
          </NativeSelect>
        </Field>
        <Field label={t('onboarding.reportingCurrency')} htmlFor="pref-ccy">
          <NativeSelect id="pref-ccy" value={reporting} onChange={(e) => setReporting(e.target.value as CurrencyCode)}>
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </NativeSelect>
        </Field>
        <Field
          label={t('onboarding.cashBuffer')}
          error={bufferError ? t('common.invalidAmount') : undefined}
          hint={!bufferError ? `${money(bufferMinor, reporting)} · ${t('onboarding.cashBufferHint')}` : undefined}
          htmlFor="pref-buffer"
        >
          <Input id="pref-buffer" inputMode="decimal" className="num" value={buffer} onChange={(e) => setBuffer(e.target.value)} />
        </Field>
        <Field label={t('onboarding.monthEndRule')} htmlFor="pref-monthend">
          <NativeSelect id="pref-monthend" value={monthEnd} onChange={(e) => setMonthEnd(e.target.value as MonthEndRule)}>
            <option value="last_day">{t('onboarding.monthEndLastDay')}</option>
            <option value="next_month_first">{t('onboarding.monthEndNextFirst')}</option>
          </NativeSelect>
        </Field>
        <Field label={t('settings.weekendRule')} htmlFor="pref-weekend">
          <NativeSelect id="pref-weekend" value={weekend} onChange={(e) => setWeekend(e.target.value as WeekendRule)}>
            <option value="none">{t('settings.weekendNone')}</option>
            <option value="previous_business_day">{t('settings.weekendPrev')}</option>
            <option value="next_business_day">{t('settings.weekendNext')}</option>
          </NativeSelect>
        </Field>
        {showTheme && (
          <Field label={t('settings.theme')} htmlFor="pref-theme">
            <NativeSelect id="pref-theme" value={theme} onChange={(e) => setThemePref(e.target.value as ThemePref)}>
              <option value="system">{t('settings.themeSystem')}</option>
              <option value="light">{t('settings.themeLight')}</option>
              <option value="dark">{t('settings.themeDark')}</option>
            </NativeSelect>
          </Field>
        )}
      </div>
      <label className="flex items-start justify-between gap-4 rounded-md border p-3 text-sm">
        <span>
          <span className="font-medium">{t('onboarding.countForeign')}</span>
          <span className="block text-xs text-muted-foreground">{t('onboarding.countForeignHint')}</span>
        </span>
        <Switch aria-label={t('onboarding.countForeign')} checked={countForeign} onCheckedChange={setCountForeign} />
      </label>
      <div className="flex justify-end">
        <Button type="submit" disabled={bufferError || updateSettings.isPending}>
          {updateSettings.isPending ? t('common.saving') : (submitLabel ?? t('common.save'))}
        </Button>
      </div>
    </form>
  )
}
