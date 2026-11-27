import type { Session } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { isSupabaseConfigured, supabase } from '@/lib/supabase/client'
import { createLocalStore, LOCAL_USER_ID } from '@/services/data/localStore'
import type { DataStore } from '@/services/data/store'
import { createSupabaseStore } from '@/services/data/supabaseStore'

const DEMO_FLAG = 'finpilot-demo-active'

export interface AuthUser {
  id: string
  email: string | null
}

interface AuthValue {
  mode: 'supabase' | 'local'
  loading: boolean
  user: AuthUser | null
  store: DataStore
  signInWithPassword: (email: string, password: string) => Promise<void>
  signUp: (email: string, password: string) => Promise<void>
  sendMagicLink: (email: string) => Promise<void>
  startDemo: () => void
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(isSupabaseConfigured)
  const [demoActive, setDemoActive] = useState(() => !isSupabaseConfigured && localStorage.getItem(DEMO_FLAG) === '1')

  const store = useMemo<DataStore>(() => (supabase ? createSupabaseStore(supabase) : createLocalStore()), [])

  useEffect(() => {
    if (!supabase) return
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setSession(data.session)
      setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s)
      // Never keep one user's cached financial data around for another session.
      if (event === 'SIGNED_OUT' || event === 'SIGNED_IN') queryClient.clear()
    })
    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [queryClient])

  const redirectTo = `${window.location.origin}${import.meta.env.BASE_URL}`

  const signInWithPassword = useCallback(async (email: string, password: string) => {
    if (!supabase) throw new Error('Supabase is not configured')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
  }, [])

  const signUp = useCallback(
    async (email: string, password: string) => {
      if (!supabase) throw new Error('Supabase is not configured')
      const { error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo } })
      if (error) throw error
    },
    [redirectTo],
  )

  const sendMagicLink = useCallback(
    async (email: string) => {
      if (!supabase) throw new Error('Supabase is not configured')
      const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo, shouldCreateUser: false } })
      if (error) throw error
    },
    [redirectTo],
  )

  const startDemo = useCallback(() => {
    localStorage.setItem(DEMO_FLAG, '1')
    setDemoActive(true)
  }, [])

  const signOut = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut()
    } else {
      localStorage.removeItem(DEMO_FLAG)
      setDemoActive(false)
    }
    queryClient.clear()
  }, [queryClient])

  const user: AuthUser | null = supabase
    ? session
      ? { id: session.user.id, email: session.user.email ?? null }
      : null
    : demoActive
      ? { id: LOCAL_USER_ID, email: null }
      : null

  const value: AuthValue = {
    mode: store.mode,
    loading,
    user,
    store,
    signInWithPassword,
    signUp,
    sendMagicLink,
    startDemo,
    signOut,
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
