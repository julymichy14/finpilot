/** Fictional fixtures for tests. Not real financial data. */
import type { LedgerAccount, LedgerTx } from '@/lib/finance/ledger'
import type { RecurringTransaction } from '@/types/db'

export const OPENING = '2030-01-01'

export const bank: LedgerAccount = {
  id: 'acc-bank', type: 'bank', currency: 'EUR', opening_balance_minor: 100_000,
  opening_balance_date: OPENING, archived_at: null, include_in_available: true, is_emergency_fund: false,
}
export const cash: LedgerAccount = {
  id: 'acc-cash', type: 'cash', currency: 'EUR', opening_balance_minor: 5_000,
  opening_balance_date: OPENING, archived_at: null, include_in_available: true, is_emergency_fund: false,
}
export const card: LedgerAccount = {
  id: 'acc-card', type: 'credit_card', currency: 'EUR', opening_balance_minor: -30_000,
  opening_balance_date: OPENING, archived_at: null,
}
export const foreign: LedgerAccount = {
  id: 'acc-usd', type: 'bank', currency: 'USD', opening_balance_minor: 20_000,
  opening_balance_date: OPENING, archived_at: null, include_in_available: true, is_emergency_fund: false,
}

let n = 0
export function tx(partial: Partial<LedgerTx> & Pick<LedgerTx, 'kind' | 'account_id' | 'amount_minor'>): LedgerTx {
  n += 1
  return {
    id: `tx-${n}`,
    status: 'posted',
    date: '2030-01-10',
    to_account_id: null,
    currency: 'EUR',
    account_amount_minor: partial.amount_minor,
    to_amount_minor: null,
    settled_amount_minor: null,
    principal_minor: null,
    interest_minor: null,
    category_id: null,
    ...partial,
  }
}

export function recurring(partial: Partial<RecurringTransaction> & Pick<RecurringTransaction, 'id' | 'kind' | 'name'>): RecurringTransaction {
  return {
    user_id: 'user-1', created_at: '', updated_at: '',
    amount_minor: 1_000, currency: 'EUR', account_id: 'acc-bank', to_account_id: null, category_id: null,
    payment_method: null, frequency: 'monthly', interval_count: 1, day_of_month: null, weekday: null, start_date: OPENING,
    end_date: null, reliability: 'confirmed', is_active: true, notes: null,
    ...partial,
  }
}
