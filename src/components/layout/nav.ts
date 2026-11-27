import { ArrowLeftRight, LayoutDashboard, Repeat, Settings, Wallet, type LucideIcon } from 'lucide-react'
import type { TKey } from '@/i18n'

export interface NavItem {
  to: string
  label: TKey
  icon: LucideIcon
  group: 'top' | 'money' | 'plan' | 'bottom'
}

export const NAV: NavItem[] = [
  { to: '/', label: 'nav.overview', icon: LayoutDashboard, group: 'top' },
  { to: '/accounts', label: 'nav.accounts', icon: Wallet, group: 'money' },
  { to: '/transactions', label: 'nav.transactions', icon: ArrowLeftRight, group: 'money' },
  { to: '/recurring', label: 'nav.recurring', icon: Repeat, group: 'plan' },
  { to: '/settings', label: 'nav.settings', icon: Settings, group: 'bottom' },
]
