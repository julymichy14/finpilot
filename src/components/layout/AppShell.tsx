import { Languages, LogOut, Menu, Moon, Plus, Sun } from 'lucide-react'
import { Suspense, useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '@/app/auth'
import { QuickAddProvider, useQuickAdd } from '@/app/quickAdd'
import { useTheme } from '@/app/theme'
import { PageSkeleton } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useUpdateSettings } from '@/hooks/useData'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { Logo } from './Logo'
import { NAV, type NavItem } from './nav'

function SideLink({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  const { t } = useI18n()
  return (
    <NavLink
      to={item.to}
      end={item.to === '/'}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'group flex min-h-10 items-center gap-3 rounded-[var(--radius)] px-3 py-2 text-[15px] font-medium transition-colors',
          isActive ? 'bg-sidebar-accent text-sidebar-accent-foreground' : 'text-sidebar-foreground hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground',
        )
      }
    >
      {({ isActive }) => (
        <>
          <item.icon className={cn('size-4', isActive ? 'text-signal' : 'opacity-70')} aria-hidden />
          <span className="flex-1">{t(item.label)}</span>
          {isActive && <span className="size-1.5 bg-signal" aria-hidden />}
        </>
      )}
    </NavLink>
  )
}

function Preferences() {
  const { t, locale, setLocale } = useI18n()
  const { resolved, setTheme } = useTheme()
  const updateSettings = useUpdateSettings()
  const toggleTheme = () => {
    const next = resolved === 'dark' ? 'light' : 'dark'
    setTheme(next)
    updateSettings.mutate({ theme: next })
  }
  const toggleLocale = () => {
    const next = locale === 'en' ? 'es' : 'en'
    setLocale(next)
    updateSettings.mutate({ locale: next })
  }
  return (
    <div className="flex gap-1">
      <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label={t('settings.theme')}>
        {resolved === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
      </Button>
      <Button variant="ghost" size="sm" onClick={toggleLocale} aria-label={t('onboarding.language')} className="gap-1.5">
        <Languages className="size-4" />
        <span className="text-xs font-semibold uppercase">{locale === 'en' ? 'ES' : 'EN'}</span>
      </Button>
    </div>
  )
}

function Sidebar() {
  const { t } = useI18n()
  const { signOut, user, mode } = useAuth()
  const groups: Array<{ key: NavItem['group']; label?: string }> = [
    { key: 'top' },
    { key: 'money', label: t('nav.money') },
    { key: 'plan', label: t('nav.plan') },
  ]
  return (
    <aside className="dark sticky top-0 hidden h-dvh flex-col bg-sidebar px-3 py-5 text-sidebar-foreground lg:flex">
      <div className="mb-8 flex items-center gap-2.5 px-2">
        <Logo />
        <span className="font-[family-name:var(--font-board)] text-xl font-semibold tracking-wide text-white">FinPilot</span>
      </div>
      <nav className="flex flex-1 flex-col gap-5" aria-label="Main">
        {groups.map((g) => (
          <div key={g.key} className="grid gap-0.5">
            {g.label && <p className="board-label px-3 pb-1.5 text-sidebar-foreground/60">{g.label}</p>}
            {NAV.filter((n) => n.group === g.key).map((n) => (
              <SideLink key={n.to} item={n} />
            ))}
          </div>
        ))}
      </nav>
      <div className="grid gap-1 border-t border-sidebar-border pt-3 text-sidebar-foreground">
        {NAV.filter((n) => n.group === 'bottom').map((n) => (
          <SideLink key={n.to} item={n} />
        ))}
        <div className="flex items-center justify-between px-1 pt-2">
          <Preferences />
          <Button variant="ghost" size="icon" onClick={signOut} aria-label={t('nav.signOut')} title={t('nav.signOut')}>
            <LogOut className="size-4" />
          </Button>
        </div>
        <p className="truncate px-3 text-xs text-sidebar-foreground/70">{mode === 'local' ? t('settings.demoMode') : user?.email}</p>
      </div>
    </aside>
  )
}

function BottomNav() {
  const { t } = useI18n()
  const { openTransaction } = useQuickAdd()
  const { signOut } = useAuth()
  const [moreOpen, setMoreOpen] = useState(false)
  const tab = 'flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold tracking-wide transition-colors'
  const primary = NAV.filter((n) => ['/', '/accounts'].includes(n.to))
  const secondary = NAV.filter((n) => ['/transactions'].includes(n.to))
  const more = NAV.filter((n) => !['/', '/accounts', '/transactions'].includes(n.to))
  const link = (n: NavItem) => (
    <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => cn(tab, isActive ? 'text-signal' : 'text-sidebar-foreground')}>
      <n.icon className="size-5" aria-hidden />
      {t(n.label)}
    </NavLink>
  )
  return (
    <>
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 flex items-stretch bg-sidebar pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {primary.map(link)}
        <div className="flex flex-1 items-center justify-center">
          <button
            type="button"
            onClick={() => openTransaction()}
            className="flex size-12 items-center justify-center rounded-[var(--radius)] bg-signal text-[#131518] transition-transform active:scale-95"
            aria-label={t('transactions.add')}
          >
            <Plus className="size-5" />
          </button>
        </div>
        {secondary.map(link)}
        <button type="button" className={cn(tab, 'text-sidebar-foreground')} onClick={() => setMoreOpen(true)}>
          <Menu className="size-5" aria-hidden />
          {t('nav.more')}
        </button>
      </nav>
      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="bottom" className="dark bg-sidebar pb-[calc(env(safe-area-inset-bottom)+1rem)] text-sidebar-foreground">
          <SheetHeader>
            <SheetTitle>{t('nav.more')}</SheetTitle>
            <SheetDescription className="sr-only">{t('nav.more')}</SheetDescription>
          </SheetHeader>
          <div className="grid gap-1 px-4">
            {more.map((n) => (
              <SideLink key={n.to} item={n} onNavigate={() => setMoreOpen(false)} />
            ))}
            <div className="mt-2 flex items-center justify-between border-t pt-3">
              <Preferences />
              <Button variant="ghost" size="sm" onClick={signOut}>
                <LogOut className="size-4" />
                {t('nav.signOut')}
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}

export function AppShell() {
  const { t } = useI18n()
  const { mode } = useAuth()
  return (
    <QuickAddProvider>
      <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
        <Sidebar />
        <div className="flex min-w-0 flex-col">
          {mode === 'local' && (
            <div className="bg-signal-wash px-4 py-1.5 text-center text-xs text-foreground">{t('app.demoBanner')}</div>
          )}
          <header className="sticky top-0 z-30 flex items-center justify-between bg-sidebar px-4 py-2.5 pt-[calc(env(safe-area-inset-top)+0.625rem)] text-white lg:hidden">
            <div className="flex items-center gap-2">
              <Logo className="size-6" />
              <span className="font-[family-name:var(--font-board)] text-lg font-semibold tracking-wide">FinPilot</span>
            </div>
          </header>
          <main className="mx-auto w-full max-w-6xl px-4 pt-6 pb-28 sm:px-6 lg:px-10 lg:pt-10 lg:pb-12">
            <Suspense fallback={<PageSkeleton />}>
              <Outlet />
            </Suspense>
          </main>
        </div>
        <BottomNav />
      </div>
    </QuickAddProvider>
  )
}
