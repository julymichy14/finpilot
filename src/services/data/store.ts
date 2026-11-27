import type { Insert, Patch, Profile, Row, TableName, UserSettings } from '@/types/db'

export type SettingsPatch = Partial<Omit<UserSettings, 'user_id' | 'created_at' | 'updated_at'>>

/**
 * Persistence boundary. The UI talks only to this interface, so the Supabase backend and the
 * local demo backend are interchangeable. Implementations must scope everything to the
 * signed-in user (Supabase does this with RLS).
 */
export interface DataStore {
  readonly mode: 'supabase' | 'local'
  list<T extends TableName>(table: T): Promise<Row<T>[]>
  insert<T extends TableName>(table: T, rows: Insert<T>[]): Promise<Row<T>[]>
  update<T extends TableName>(table: T, id: string, patch: Patch<T>): Promise<Row<T>>
  remove<T extends TableName>(table: T, id: string): Promise<void>
  getSettings(): Promise<UserSettings>
  updateSettings(patch: SettingsPatch): Promise<UserSettings>
  getProfile(): Promise<Profile>
  updateProfile(patch: { display_name: string | null }): Promise<Profile>
  /** Every user-owned row, for the JSON backup download. */
  exportAll(): Promise<Record<string, unknown[]>>
  /** Permanently deletes the user's account and all data. */
  deleteAccount(): Promise<void>
}

export class DataError extends Error {
  override name = 'DataError'
  readonly code?: string
  constructor(message: string, code?: string) {
    super(message)
    this.code = code
  }
}

/** Tables included in exports (order = restore order). */
export const EXPORT_TABLES = [
  'accounts',
  'credit_cards',
  'credit_card_statements',
  'categories',
  'recurring_transactions',
  'subscriptions',
  'debts',
  'debt_installments',
  'transactions',
  'budgets',
  'savings_goals',
  'savings_contributions',
  'financial_scenarios',
  'financial_decisions',
  'reminders',
  'notifications',
  'tax_years',
  'tax_documents',
  'tax_records',
  'exchange_rates',
  'audit_logs',
] as const
