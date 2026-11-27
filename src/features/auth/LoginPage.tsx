import { Mail } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '@/app/auth'
import { Field } from '@/components/form/fields'
import { Logo } from '@/components/layout/Logo'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/i18n'
import { seedDemoData } from '@/services/data/demoSeed'
import { hasLocalData, resetLocalData } from '@/services/data/localStore'

export function LoginPage() {
  const { locale, setLocale } = useI18n()
  const auth = useAuth()
  if (auth.user) return <Navigate to="/" replace />

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-muted/40 px-4 py-10">
      <div className="mb-6 flex items-center gap-2.5">
        <Logo className="size-9" />
        <span className="text-xl font-semibold tracking-tight">FinPilot</span>
      </div>
      <Card className="w-full max-w-sm">
        {auth.mode === 'supabase' ? <SupabaseSignIn /> : <DemoStart />}
      </Card>
      <button type="button" className="mt-6 text-xs text-muted-foreground hover:text-foreground" onClick={() => setLocale(locale === 'en' ? 'es' : 'en')}>
        {locale === 'en' ? 'Español' : 'English'}
      </button>
    </div>
  )
}

function SupabaseSignIn() {
  const { t } = useI18n()
  const { signInWithPassword, signUp, sendMagicLink } = useAuth()
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!emailValid || password.length < (mode === 'signup' ? 10 : 1)) return
    setBusy(true)
    setMessage(null)
    try {
      if (mode === 'signin') await signInWithPassword(email.trim(), password)
      else {
        await signUp(email.trim(), password)
        setMessage(t('auth.signUpSent'))
      }
    } catch {
      // Generic message: do not reveal whether an account exists.
      toast.error(t('auth.errorGeneric'))
    } finally {
      setBusy(false)
    }
  }

  const magic = async () => {
    if (!emailValid) return
    setBusy(true)
    try {
      await sendMagicLink(email.trim())
    } catch {
      // Same response either way to avoid account enumeration.
    } finally {
      setMessage(t('auth.magicLinkSent'))
      setBusy(false)
    }
  }

  return (
    <>
      <CardHeader>
        <CardTitle>{mode === 'signin' ? t('auth.title') : t('auth.signUp')}</CardTitle>
        <CardDescription>{t('auth.subtitle')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <Field label={t('auth.email')} htmlFor="auth-email">
            <Input id="auth-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Field>
          <Field label={t('auth.password')} hint={mode === 'signup' ? t('auth.passwordHint') : undefined} htmlFor="auth-password">
            <Input
              id="auth-password"
              type="password"
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              minLength={mode === 'signup' ? 10 : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </Field>
          <Button type="submit" disabled={busy || !emailValid || password.length < (mode === 'signup' ? 10 : 1)}>
            {mode === 'signin' ? t('auth.signIn') : t('auth.signUp')}
          </Button>
          {mode === 'signin' && (
            <>
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <span className="h-px flex-1 bg-border" />
                {t('auth.or')}
                <span className="h-px flex-1 bg-border" />
              </div>
              <Button type="button" variant="outline" onClick={magic} disabled={busy || !emailValid}>
                <Mail className="size-4" />
                {t('auth.magicLink')}
              </Button>
            </>
          )}
          {message && (
            <p className="rounded-md bg-accent px-3 py-2 text-sm text-accent-foreground" role="status">
              {message}
            </p>
          )}
          <button type="button" className="text-sm text-primary hover:underline" onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setMessage(null) }}>
            {mode === 'signin' ? t('auth.switchToSignUp') : t('auth.switchToSignIn')}
          </button>
        </form>
      </CardContent>
    </>
  )
}

let sampleLinkUsed = false

function DemoStart() {
  const { t } = useI18n()
  const { startDemo, store } = useAuth()
  const [busy, setBusy] = useState(false)
  const existing = hasLocalData()

  // Demo deep link: /login#sample opens the fictional sample data (used for screenshots and reviews).
  // Runs once per page load even under StrictMode's double effects, and clears the hash.
  useEffect(() => {
    if (window.location.hash !== '#sample' || sampleLinkUsed) return
    sampleLinkUsed = true
    history.replaceState(null, '', window.location.pathname)
    void start(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const start = async (withSample: boolean) => {
    setBusy(true)
    try {
      // Both options start from a clean local database ("Continue" keeps existing data).
      resetLocalData()
      if (withSample) await seedDemoData(store)
      startDemo()
    } catch (e) {
      toast.error((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <>
      <CardHeader>
        <CardTitle>{t('auth.demoTitle')}</CardTitle>
        <CardDescription>{t('auth.demoBody')}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-2">
        {existing && (
          <Button onClick={() => startDemo()} disabled={busy}>
            {t('auth.demoContinue')}
          </Button>
        )}
        <Button variant={existing ? 'outline' : 'default'} onClick={() => start(true)} disabled={busy}>
          {t('auth.demoSample')}
        </Button>
        <Button variant="outline" onClick={() => start(false)} disabled={busy}>
          {existing ? t('auth.demoReset') : t('auth.demoEmpty')}
        </Button>
      </CardContent>
    </>
  )
}
