import { lazy, Suspense, useEffect, useRef } from 'react'
import { Link, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { AppShell } from '@/components/layout/AppShell'
import { ErrorState, PageSkeleton } from '@/components/states'
import { Button } from '@/components/ui/button'
import { LoginPage } from '@/features/auth/LoginPage'
import { useSettings } from '@/hooks/useData'
import { useI18n } from '@/i18n'
import { useAuth } from './auth'
import { useTheme } from './theme'

const AccountsPage = lazy(() => import('@/features/accounts/AccountsPage').then((m) => ({ default: m.AccountsPage })))
const OverviewPage = lazy(() => import('@/features/dashboard/OverviewPage').then((m) => ({ default: m.OverviewPage })))
const OnboardingPage = lazy(() => import('@/features/onboarding/OnboardingPage').then((m) => ({ default: m.OnboardingPage })))
const RecurringPage = lazy(() => import('@/features/recurring/RecurringPage').then((m) => ({ default: m.RecurringPage })))
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })))
const TransactionsPage = lazy(() => import('@/features/transactions/TransactionsPage').then((m) => ({ default: m.TransactionsPage })))

/** Requires a signed-in user, applies their saved preferences, and enforces onboarding. */
function RequireAuth() {
  const { user, loading } = useAuth()
  const settings = useSettings()
  const location = useLocation()
  const { locale, setLocale } = useI18n()
  const { setTheme } = useTheme()
  const applied = useRef(false)

  useEffect(() => {
    if (!settings.data || applied.current) return
    applied.current = true
    if (settings.data.locale !== locale) setLocale(settings.data.locale)
    setTheme(settings.data.theme)
  }, [settings.data, locale, setLocale, setTheme])

  if (loading) return <FullPageLoading />
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (settings.isLoading) return <FullPageLoading />
  if (settings.error) {
    return (
      <div className="mx-auto max-w-lg p-6">
        <ErrorState error={settings.error} onRetry={() => settings.refetch()} />
      </div>
    )
  }
  const onboarded = Boolean(settings.data?.onboarding_completed_at)
  if (!onboarded && location.pathname !== '/onboarding') return <Navigate to="/onboarding" replace />
  if (onboarded && location.pathname === '/onboarding') return <Navigate to="/" replace />
  return (
    <Suspense fallback={<FullPageLoading />}>
      <Outlet />
    </Suspense>
  )
}

function FullPageLoading() {
  return (
    <div className="mx-auto max-w-5xl p-6">
      <PageSkeleton />
    </div>
  )
}

function NotFound() {
  const { t } = useI18n()
  return (
    <div className="py-20 text-center">
      <p className="text-lg font-medium">{t('app.notFound')}</p>
      <Button asChild variant="outline" className="mt-4">
        <Link to="/">{t('app.goHome')}</Link>
      </Button>
    </div>
  )
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireAuth />}>
        <Route path="/onboarding" element={<OnboardingPage />} />
        <Route element={<AppShell />}>
          <Route index element={<OverviewPage />} />
          <Route path="accounts" element={<AccountsPage />} />
          <Route path="transactions" element={<TransactionsPage />} />
          <Route path="recurring" element={<RecurringPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Route>
    </Routes>
  )
}
