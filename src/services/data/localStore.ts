/**
 * Browser-only demo backend (localStorage). Used when Supabase is not configured.
 * Data never leaves this browser and is not synced. It mirrors the key database rules
 * (duplicate recurring payments, audit trail, referential checks) so behaviour matches production.
 */
import { DEFAULT_CATEGORIES } from '@/lib/finance/defaultCategories'
import type { AuditLog, Insert, Patch, Profile, Row, TableName, UserSettings } from '@/types/db'
import { DataError, type DataStore, type SettingsPatch } from './store'

const KEY = 'finpilot-demo-v1'
export const LOCAL_USER_ID = '00000000-0000-4000-8000-000000000de0'
const AUDITED = new Set<string>(['accounts', 'transactions', 'credit_cards', 'debts'])

interface LocalDb {
  tables: Record<string, Record<string, unknown>[]>
  settings: UserSettings
  profile: Profile
}

const now = () => new Date().toISOString()

function freshDb(): LocalDb {
  const ts = now()
  return {
    tables: {
      categories: DEFAULT_CATEGORIES.map((c) => ({
        ...c, id: crypto.randomUUID(), user_id: LOCAL_USER_ID, icon: null, parent_id: null, archived_at: null, created_at: ts, updated_at: ts,
      })),
    },
    settings: {
      user_id: LOCAL_USER_ID, locale: 'en', theme: 'system', reporting_currency: 'EUR', cash_buffer_minor: 50_000,
      month_end_rule: 'last_day', weekend_rule: 'none', count_foreign_in_available: false, timezone: 'Europe/Berlin',
      onboarding_completed_at: null, created_at: ts, updated_at: ts,
    },
    profile: { id: LOCAL_USER_ID, display_name: null, created_at: ts, updated_at: ts },
  }
}

export function hasLocalData(): boolean {
  return localStorage.getItem(KEY) !== null
}

export function resetLocalData(): void {
  localStorage.removeItem(KEY)
}

export function createLocalStore(): DataStore {
  const load = (): LocalDb => {
    const raw = localStorage.getItem(KEY)
    if (!raw) {
      const db = freshDb()
      localStorage.setItem(KEY, JSON.stringify(db))
      return db
    }
    return JSON.parse(raw) as LocalDb
  }
  const save = (db: LocalDb) => localStorage.setItem(KEY, JSON.stringify(db))
  const rows = (db: LocalDb, t: string) => (db.tables[t] ??= [])

  const audit = (db: LocalDb, table: string, action: AuditLog['action'], oldRow: unknown, newRow: unknown) => {
    if (!AUDITED.has(table)) return
    const rec = (newRow ?? oldRow) as { id: string }
    rows(db, 'audit_logs').push({
      id: crypto.randomUUID(), user_id: LOCAL_USER_ID, table_name: table, record_id: rec.id, action,
      old_data: oldRow ?? null, new_data: newRow ?? null, created_at: now(),
    })
  }

  const checkInsert = (db: LocalDb, table: string, row: Record<string, unknown>) => {
    if (table === 'transactions' && row.recurring_id) {
      const dup = rows(db, 'transactions').some(
        (t) => t.id !== row.id && t.recurring_id === row.recurring_id && t.occurrence_date === row.occurrence_date,
      )
      if (dup) throw new DataError('This occurrence has already been recorded', '23505')
    }
    if (table === 'transactions' && row.kind === 'transfer' && (!row.to_account_id || row.to_account_id === row.account_id)) {
      throw new DataError('A transfer needs a different destination account', '23514')
    }
  }

  return {
    mode: 'local',
    async list<T extends TableName>(table: T) {
      return structuredClone(rows(load(), table)) as unknown as Row<T>[]
    },
    async insert<T extends TableName>(table: T, input: Insert<T>[]) {
      const db = load()
      const ts = now()
      const created = input.map((r) => ({ id: crypto.randomUUID(), ...r, user_id: LOCAL_USER_ID, created_at: ts, updated_at: ts }) as Record<string, unknown>)
      for (const row of created) {
        checkInsert(db, table, row)
        rows(db, table).push(row)
        audit(db, table, 'insert', null, row)
      }
      save(db)
      return structuredClone(created) as unknown as Row<T>[]
    },
    async update<T extends TableName>(table: T, id: string, patch: Patch<T>) {
      const db = load()
      const list = rows(db, table)
      const idx = list.findIndex((r) => r.id === id)
      if (idx < 0) throw new DataError('Record not found', 'PGRST116')
      const before = list[idx]!
      const after = { ...before, ...patch, updated_at: now() }
      checkInsert(db, table, after)
      list[idx] = after
      audit(db, table, 'update', before, after)
      save(db)
      return structuredClone(after) as unknown as Row<T>
    },
    async remove(table, id) {
      const db = load()
      if (table === 'accounts') {
        const used = rows(db, 'transactions').some((t) => t.account_id === id || t.to_account_id === id)
        if (used) throw new DataError('Account has transactions; archive it instead', '23503')
        db.tables.credit_cards = rows(db, 'credit_cards').filter((c) => c.account_id !== id)
      }
      const list = rows(db, table)
      const before = list.find((r) => r.id === id)
      db.tables[table] = list.filter((r) => r.id !== id)
      if (before) audit(db, table, 'delete', before, null)
      save(db)
    },
    async getSettings() {
      return structuredClone(load().settings)
    },
    async updateSettings(patch: SettingsPatch) {
      const db = load()
      db.settings = { ...db.settings, ...patch, updated_at: now() }
      save(db)
      return structuredClone(db.settings)
    },
    async getProfile() {
      return structuredClone(load().profile)
    },
    async updateProfile(patch) {
      const db = load()
      db.profile = { ...db.profile, ...patch, updated_at: now() }
      save(db)
      return structuredClone(db.profile)
    },
    async exportAll() {
      const db = load()
      return { profile: [db.profile], user_settings: [db.settings], ...structuredClone(db.tables) }
    },
    async deleteAccount() {
      resetLocalData()
    },
  }
}
