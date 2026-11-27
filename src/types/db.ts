/**
 * Row types mirroring supabase/migrations. Hand-maintained (the Supabase CLI generator can
 * replace this file once a project is linked: `supabase gen types typescript`).
 * Money columns are integers in minor units. Postgres bigint arrives as a JS number; values
 * stay far below Number.MAX_SAFE_INTEGER for personal finance.
 */
import type { CurrencyCode } from '@/lib/money/money'

export type ISODate = string // YYYY-MM-DD
export type ISODateTime = string

export type AccountType = 'bank' | 'cash' | 'credit_card' | 'savings'
export type TxKind = 'income' | 'expense' | 'transfer' | 'refund' | 'adjustment' | 'debt_repayment'
export type TxStatus = 'pending' | 'posted' | 'refunded' | 'disputed'
export type PaymentMethod =
  | 'bank_transfer'
  | 'direct_debit'
  | 'debit_card'
  | 'credit_card'
  | 'cash'
  | 'paypal'
  | 'other'
export type Frequency = 'once' | 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly'
export type Reliability = 'confirmed' | 'expected' | 'uncertain'
export type MonthEndRule = 'last_day' | 'next_month_first'
export type WeekendRule = 'none' | 'previous_business_day' | 'next_business_day'
export type Locale = 'en' | 'es'
export type ThemePref = 'light' | 'dark' | 'system'

interface Owned {
  id: string
  user_id: string
  created_at: ISODateTime
  updated_at: ISODateTime
}

export interface Profile {
  id: string
  display_name: string | null
  created_at: ISODateTime
  updated_at: ISODateTime
}

export interface UserSettings {
  user_id: string
  locale: Locale
  theme: ThemePref
  reporting_currency: CurrencyCode
  cash_buffer_minor: number
  month_end_rule: MonthEndRule
  weekend_rule: WeekendRule
  count_foreign_in_available: boolean
  timezone: string
  onboarding_completed_at: ISODateTime | null
  created_at: ISODateTime
  updated_at: ISODateTime
}

export interface Account extends Owned {
  name: string
  type: AccountType
  currency: CurrencyCode
  institution: string | null
  country: string | null
  opening_balance_minor: number
  opening_balance_date: ISODate
  include_in_available: boolean
  is_emergency_fund: boolean
  sort_order: number
  notes: string | null
  archived_at: ISODateTime | null
}

export interface CreditCard extends Owned {
  account_id: string
  issuing_country: string | null
  credit_limit_minor: number | null
  personal_limit_minor: number | null
  statement_day: number | null
  payment_day: number | null
  next_payment_date: ISODate | null
  pays_in_full: boolean
  payment_account_id: string | null
}

export interface Category extends Owned {
  kind: 'income' | 'expense'
  system_key: string | null
  name: string
  color: string | null
  icon: string | null
  is_essential: boolean
  parent_id: string | null
  archived_at: ISODateTime | null
}

export interface RecurringTransaction extends Owned {
  kind: 'income' | 'expense' | 'transfer'
  name: string
  amount_minor: number | null
  currency: CurrencyCode
  account_id: string | null
  to_account_id: string | null
  category_id: string | null
  payment_method: PaymentMethod | null
  frequency: Frequency
  interval_count: number
  day_of_month: number | null
  weekday: number | null
  start_date: ISODate
  end_date: ISODate | null
  reliability: Reliability
  is_active: boolean
  notes: string | null
}

export interface Transaction extends Owned {
  kind: TxKind
  status: TxStatus
  date: ISODate
  account_id: string
  to_account_id: string | null
  amount_minor: number
  currency: CurrencyCode
  fx_rate: string | null
  fx_date: ISODate | null
  account_amount_minor: number
  to_amount_minor: number | null
  settled_amount_minor: number | null
  category_id: string | null
  payment_method: PaymentMethod | null
  merchant: string | null
  description: string | null
  tags: string[]
  notes: string | null
  tax_relevant: boolean
  tax_year: number | null
  tax_category: string | null
  receipt_path: string | null
  recurring_id: string | null
  occurrence_date: ISODate | null
  debt_id: string | null
  debt_installment_id: string | null
  principal_minor: number | null
  interest_minor: number | null
  refund_of_id: string | null
  credit_card_statement_id: string | null
}

export interface ExchangeRate extends Owned {
  base_currency: CurrencyCode
  quote_currency: CurrencyCode
  rate: string
  rate_date: ISODate
  source: 'manual' | 'ecb'
}

export interface AuditLog {
  id: string
  user_id: string
  table_name: string
  record_id: string
  action: 'insert' | 'update' | 'delete'
  old_data: Record<string, unknown> | null
  new_data: Record<string, unknown> | null
  created_at: ISODateTime
}

export interface Debt extends Owned {
  creditor: string
  description: string | null
  currency: CurrencyCode
  initial_principal_minor: number
  interest_rate_bps: number
  start_date: ISODate
  target_date: ISODate | null
  status: 'active' | 'paused' | 'paid_off'
  notes: string | null
}

/** Tables the generic data store can read and write in Phase 1. */
export interface Tables {
  accounts: Account
  credit_cards: CreditCard
  categories: Category
  recurring_transactions: RecurringTransaction
  transactions: Transaction
  exchange_rates: ExchangeRate
  audit_logs: AuditLog
  debts: Debt
}
export type TableName = keyof Tables
export type Row<T extends TableName> = Tables[T]
type ServerManaged = 'id' | 'user_id' | 'created_at' | 'updated_at'
export type Insert<T extends TableName> = Omit<Row<T>, ServerManaged> & { id?: string }
export type Patch<T extends TableName> = Partial<Omit<Row<T>, ServerManaged>>
