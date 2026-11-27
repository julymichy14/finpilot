import { Download, LogOut } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '@/app/auth'
import { Field } from '@/components/form/fields'
import { PageHeader } from '@/components/layout/PageHeader'
import { ErrorState, PageSkeleton } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useProfile, useSettings } from '@/hooks/useData'
import { useI18n } from '@/i18n'
import { downloadFile } from '@/lib/download'
import { PreferencesForm } from './PreferencesForm'
import { RatesEditor } from './RatesEditor'

export function SettingsPage() {
  const { t } = useI18n()
  const { store, user, mode, signOut } = useAuth()
  const navigate = useNavigate()
  const settings = useSettings()
  const profile = useProfile()
  const [confirmText, setConfirmText] = useState('')
  const [busy, setBusy] = useState(false)

  if (settings.isLoading || profile.isLoading) return <PageSkeleton />
  if (settings.error) return <ErrorState error={settings.error} onRetry={() => settings.refetch()} />

  const exportJson = async () => {
    setBusy(true)
    try {
      const data = await store.exportAll()
      const payload = { app: 'FinPilot', format: 1, exported_at: new Date().toISOString(), data }
      downloadFile(`finpilot-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(payload, null, 2), 'application/json')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const deleteAccount = async () => {
    if (confirmText !== 'DELETE') return
    setBusy(true)
    try {
      await store.deleteAccount()
      await signOut()
      navigate('/login', { replace: true })
    } catch (e) {
      toast.error((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader title={t('settings.title')} />
      <div className="grid max-w-3xl gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('settings.preferences')}</CardTitle>
          </CardHeader>
          <CardContent>
            <PreferencesForm />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('settings.rates')}</CardTitle>
            <CardDescription>{t('settings.ratesBody')}</CardDescription>
          </CardHeader>
          <CardContent>
            <RatesEditor />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('settings.data')}</CardTitle>
            <CardDescription>{t('settings.exportJsonHint')}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <Button variant="outline" onClick={exportJson} disabled={busy} className="w-fit">
              <Download className="size-4" />
              {t('settings.exportJson')}
            </Button>
            <p className="text-xs text-muted-foreground">{t('settings.reminderNote')}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('settings.session')}</CardTitle>
            <CardDescription>{mode === 'local' ? t('settings.demoMode') : t('settings.signedInAs', { email: user?.email ?? '' })}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" onClick={signOut} className="w-fit">
              <LogOut className="size-4" />
              {t('nav.signOut')}
            </Button>
          </CardContent>
        </Card>

        <Card className="border-destructive/40">
          <CardHeader>
            <CardTitle className="text-base text-destructive">{t('settings.dangerZone')}</CardTitle>
            <CardDescription>{t('settings.deleteBody')}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:max-w-sm">
            <Field label={t('settings.deleteConfirmLabel')} htmlFor="del-confirm">
              <Input id="del-confirm" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" />
            </Field>
            <Button variant="destructive" disabled={confirmText !== 'DELETE' || busy} onClick={deleteAccount}>
              {t('settings.deleteButton')}
            </Button>
          </CardContent>
        </Card>
      </div>
    </>
  )
}
