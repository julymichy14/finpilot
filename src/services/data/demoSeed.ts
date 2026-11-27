/**
 * Fictional sample data for demo mode only. Never used with a real Supabase project.
 * Figures are invented and intentionally different from any real user's finances.
 */
import { addDays, todayISO } from '@/lib/finance/recurrence'
import type { Insert } from '@/types/db'
import type { DataStore } from './store'

const txBase = {
  status: 'posted' as const, to_account_id: null, fx_rate: null, fx_date: null, to_amount_minor: null, settled_amount_minor: null,
  category_id: null, payment_method: null, merchant: null, description: null, tags: [], notes: null, tax_relevant: false,
  tax_year: null, tax_category: null, receipt_path: null, recurring_id: null, occurrence_date: null, debt_id: null,
  debt_installment_id: null, principal_minor: null, interest_minor: null, refund_of_id: null, credit_card_statement_id: null,
}

export async function seedDemoData(store: DataStore): Promise<void> {
  const today = todayISO()
  const opening = addDays(today, -10)
  const cats = await store.list('categories')
  const cat = (key: string) => cats.find((c) => c.system_key === key)?.id ?? null

  const [bank, cash, card] = await store.insert('accounts', [
    { name: 'Demo Girokonto', type: 'bank', currency: 'EUR', institution: 'Example Bank', country: 'DE', opening_balance_minor: 124_000, opening_balance_date: opening, include_in_available: true, is_emergency_fund: false, sort_order: 0, notes: null, archived_at: null },
    { name: 'Wallet', type: 'cash', currency: 'EUR', institution: null, country: null, opening_balance_minor: 6_000, opening_balance_date: opening, include_in_available: true, is_emergency_fund: false, sort_order: 1, notes: null, archived_at: null },
    { name: 'Demo Visa', type: 'credit_card', currency: 'EUR', institution: 'Example Card Co.', country: 'DE', opening_balance_minor: -31_000, opening_balance_date: opening, include_in_available: false, is_emergency_fund: false, sort_order: 2, notes: null, archived_at: null },
    { name: 'Ahorro', type: 'savings', currency: 'HNL', institution: 'Banco Ejemplo', country: 'HN', opening_balance_minor: 300_000, opening_balance_date: opening, include_in_available: false, is_emergency_fund: false, sort_order: 3, notes: null, archived_at: null },
  ])
  await store.insert('credit_cards', [
    { account_id: card!.id, issuing_country: 'DE', credit_limit_minor: 150_000, personal_limit_minor: 50_000, statement_day: 5, payment_day: 20, next_payment_date: null, pays_in_full: true, payment_account_id: bank!.id },
  ])
  await store.insert('exchange_rates', [
    { base_currency: 'USD', quote_currency: 'EUR', rate: '0.93', rate_date: opening, source: 'manual' },
    { base_currency: 'HNL', quote_currency: 'EUR', rate: '0.036', rate_date: opening, source: 'manual' },
  ])
  const rec = (r: Partial<Insert<'recurring_transactions'>> & Pick<Insert<'recurring_transactions'>, 'kind' | 'name' | 'amount_minor'>): Insert<'recurring_transactions'> => ({
    currency: 'EUR', account_id: bank!.id, to_account_id: null, category_id: null, payment_method: null, frequency: 'monthly',
    interval_count: 1, day_of_month: null, weekday: null, start_date: opening, end_date: null, reliability: 'confirmed', is_active: true, notes: null, ...r,
  })
  await store.insert('recurring_transactions', [
    rec({ kind: 'income', name: 'Part-time job', amount_minor: 95_000, day_of_month: 21, category_id: cat('salary'), payment_method: 'bank_transfer' }),
    rec({ kind: 'income', name: 'Family support', amount_minor: 30_000, day_of_month: 28, category_id: cat('family_support'), reliability: 'expected' }),
    rec({ kind: 'expense', name: 'Room rent', amount_minor: 62_000, day_of_month: 30, category_id: cat('rent'), payment_method: 'bank_transfer' }),
    rec({ kind: 'expense', name: 'Health insurance', amount_minor: 13_000, day_of_month: 15, category_id: cat('insurance'), payment_method: 'direct_debit' }),
    rec({ kind: 'expense', name: 'Mobile plan', amount_minor: 1_500, day_of_month: 11, category_id: cat('phone_internet'), payment_method: 'direct_debit' }),
    rec({ kind: 'expense', name: 'Streaming', amount_minor: 899, day_of_month: 3, account_id: card!.id, category_id: cat('subscriptions'), payment_method: 'credit_card' }),
    rec({ kind: 'expense', name: 'AI assistant', amount_minor: 2_000, currency: 'USD', day_of_month: 23, account_id: card!.id, category_id: cat('subscriptions'), payment_method: 'credit_card' }),
    rec({ kind: 'expense', name: 'Design tool (paused)', amount_minor: 1_100, day_of_month: 8, account_id: card!.id, category_id: cat('subscriptions'), payment_method: 'credit_card', is_active: false }),
  ])
  const tx = (t: Partial<Insert<'transactions'>> & Pick<Insert<'transactions'>, 'kind' | 'date' | 'account_id' | 'amount_minor'>): Insert<'transactions'> => ({
    ...txBase, currency: 'EUR', account_amount_minor: t.amount_minor, ...t,
  })
  await store.insert('transactions', [
    tx({ kind: 'expense', date: addDays(today, -8), account_id: card!.id, amount_minor: 2_340, category_id: cat('groceries'), merchant: 'Supermarket', payment_method: 'credit_card' }),
    tx({ kind: 'transfer', date: addDays(today, -6), account_id: bank!.id, to_account_id: cash!.id, amount_minor: 5_000, to_amount_minor: 5_000, description: 'ATM withdrawal', payment_method: 'debit_card' }),
    tx({ kind: 'expense', date: addDays(today, -5), account_id: cash!.id, amount_minor: 420, category_id: cat('dining'), merchant: 'Café', payment_method: 'cash' }),
    tx({ kind: 'expense', date: addDays(today, -3), account_id: card!.id, amount_minor: 1_890, category_id: cat('groceries'), merchant: 'Supermarket', payment_method: 'credit_card' }),
    tx({ kind: 'expense', date: addDays(today, -2), account_id: card!.id, amount_minor: 2_000, currency: 'USD', fx_rate: '0.93', fx_date: addDays(today, -2), account_amount_minor: 1_860, category_id: cat('education'), merchant: 'Online course', payment_method: 'credit_card', tax_relevant: true }),
    tx({ kind: 'expense', date: addDays(today, -1), account_id: bank!.id, amount_minor: 1_250, category_id: cat('hygiene'), merchant: 'Drugstore', payment_method: 'debit_card' }),
  ])
  await store.updateProfile({ display_name: 'Alex' })
  await store.updateSettings({ onboarding_completed_at: new Date().toISOString() })
}
