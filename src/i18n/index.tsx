import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { Locale } from '@/types/db'
import { en, type Dictionary } from './en'
import { es } from './es'

const DICTS: Record<Locale, Dictionary> = { en, es }
const STORAGE_KEY = 'finpilot-locale'

type Join<K, P> = K extends string ? (P extends string ? `${K}.${P}` : never) : never
type Paths<T> = { [K in keyof T]: T[K] extends string ? K : Join<K, Paths<T[K]>> }[keyof T]
export type TKey = Paths<Dictionary>

function resolve(dict: Dictionary, key: string): string {
  let cur: unknown = dict
  for (const part of key.split('.')) cur = (cur as Record<string, unknown> | undefined)?.[part]
  return typeof cur === 'string' ? cur : key
}

interface I18nValue {
  locale: Locale
  setLocale: (l: Locale) => void
  t: (key: TKey, vars?: Record<string, string | number>) => string
  /** Look up a dynamic key (e.g. a category system_key) with a fallback. */
  tDynamic: (key: string, fallback: string) => string
}

const I18nContext = createContext<I18nValue | null>(null)

function initialLocale(): Locale {
  const stored = localStorage.getItem(STORAGE_KEY)
  if (stored === 'en' || stored === 'es') return stored
  return navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en'
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale)
  const setLocale = useCallback((l: Locale) => {
    localStorage.setItem(STORAGE_KEY, l)
    document.documentElement.lang = l
    setLocaleState(l)
  }, [])

  const value = useMemo<I18nValue>(() => {
    const dict = DICTS[locale]
    return {
      locale,
      setLocale,
      t: (key, vars) => {
        let s = resolve(dict, key)
        if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v))
        return s
      },
      tDynamic: (key, fallback) => {
        const s = resolve(dict, key)
        return s === key ? fallback : s
      },
    }
  }, [locale, setLocale])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider')
  return ctx
}
