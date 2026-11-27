/**
 * Ledger rules: how each transaction affects account balances and how it is reported.
 *
 * Sign convention: every account balance is signed in its own currency.
 * Assets (bank, cash, savings) are positive. A credit card balance is negative when money is owed.
 *
 *  kind            | balance effect                         | reported as
 *  ----------------|----------------------------------------|-----------------------------
 *  income          | account +                              | income
 *  expense         | account −  (card: liability grows)     | expense (on purchase date)
 *  refund          | account +                              | negative expense
 *  transfer        | from −, to +  (card payment, ATM, …)   | nothing (not income/expense)
 *  debt_repayment  | account −                              | interest part only = expense
 *  adjustment      | account ± (reconciliation)             | nothing
 */
import { convertWithLookup, type RateLookup } from '@/lib/currency/rates'
import { sumMinor, type CurrencyCode } from '@/lib/money/money'
import type { Account, AccountType, Transaction } from '@/types/db'

export type LedgerTx = Pick<
  Transaction,
  | 'id'
  | 'kind'
  | 'status'
  | 'date'
  | 'account_id'
  | 'to_account_id'
  | 'amount_minor'
  | 'currency'
  | 'account_amount_minor'
  | 'to_amount_minor'
  | 'settled_amount_minor'
  | 'principal_minor'
  | 'interest_minor'
  | 'category_id'
>

export type LedgerAccount = Pick<
  Account,
  'id' | 'type' | 'currency' | 'opening_balance_minor' | 'opening_balance_date' | 'archived_at'
> &
  Partial<Pick<Account, 'include_in_available' | 'is_emergency_fund' | 'name'>>

export const ASSET_TYPES: readonly AccountType[] = ['bank', 'cash', 'savings']
export const isLiabilityAccount = (a: Pick<Account, 'type'>) => a.type === 'credit_card'

/** Amount that actually hit the source account, in that account's currency (positive except adjustments). */
export function sourceAmount(tx: LedgerTx): number {
  return tx.settled_amount_minor ?? tx.account_amount_minor
}

/** Signed effect of one transaction on each account it touches (account currency). */
export function transactionEffects(tx: LedgerTx): Array<{ accountId: string; delta: number }> {
  const amt = sourceAmount(tx)
  switch (tx.kind) {
    case 'income':
    case 'refund':
      return [{ accountId: tx.account_id, delta: amt }]
    case 'expense':
    case 'debt_repayment':
      return [{ accountId: tx.account_id, delta: -amt }]
    case 'adjustment':
      return [{ accountId: tx.account_id, delta: amt }]
    case 'transfer': {
      if (!tx.to_account_id) throw new Error(`Transfer ${tx.id} has no destination account`)
      return [
        { accountId: tx.account_id, delta: -amt },
        { accountId: tx.to_account_id, delta: tx.to_amount_minor ?? amt },
      ]
    }
  }
}

/**
 * Balance of every account = opening balance + effects of transactions dated on or after the
 * opening-balance date (earlier transactions are already inside the opening snapshot).
 * Optionally only up to `asOf` (inclusive).
 */
export function computeBalances(
  accounts: readonly LedgerAccount[],
  txs: readonly LedgerTx[],
  asOf?: string,
): Map<string, number> {
  const balances = new Map<string, number>()
  const openingDate = new Map<string, string>()
  for (const a of accounts) {
    balances.set(a.id, a.opening_balance_minor)
    openingDate.set(a.id, a.opening_balance_date)
  }
  for (const tx of txs) {
    if (asOf && tx.date > asOf) continue
    for (const { accountId, delta } of transactionEffects(tx)) {
      const opened = openingDate.get(accountId)
      if (opened === undefined) continue // account not loaded (e.g. filtered out)
      if (tx.date < opened) continue
      balances.set(accountId, sumMinor([balances.get(accountId) ?? 0, delta]))
    }
  }
  return balances
}

/** Amount owed on a credit card (positive number), from its signed balance. */
export function cardOutstanding(balance: number): number {
  return balance < 0 ? -balance : 0
}

export type ReportClass = 'income' | 'expense' | 'none'

/**
 * Reporting amount of a transaction in its *original* sense:
 * income positive, expense positive, refund as negative expense, interest as expense.
 * Transfers, adjustments and debt principal are never income or expense.
 */
export function reportingContribution(tx: LedgerTx): { cls: ReportClass; amount: number; currencyAmount: 'account' | 'interest' } {
  switch (tx.kind) {
    case 'income':
      return { cls: 'income', amount: sourceAmount(tx), currencyAmount: 'account' }
    case 'expense':
      return { cls: 'expense', amount: sourceAmount(tx), currencyAmount: 'account' }
    case 'refund':
      return { cls: 'expense', amount: -sourceAmount(tx), currencyAmount: 'account' }
    case 'debt_repayment':
      return { cls: 'expense', amount: tx.interest_minor ?? 0, currencyAmount: 'interest' }
    case 'transfer':
    case 'adjustment':
      return { cls: 'none', amount: 0, currencyAmount: 'account' }
  }
}

export interface PeriodTotals {
  income: number
  expenses: number
  net: number
  /** Transactions that could not be converted to the reporting currency. */
  unconverted: string[]
}

/**
 * Income and expense totals in the reporting currency for [from, to] inclusive.
 * Account-currency amounts are converted with the rate on the transaction date.
 */
export function periodTotals(
  txs: readonly LedgerTx[],
  accountsById: ReadonlyMap<string, Pick<Account, 'currency'>>,
  reporting: CurrencyCode,
  lookup: RateLookup,
  from: string,
  to: string,
): PeriodTotals {
  let income = 0
  let expenses = 0
  const unconverted: string[] = []
  for (const tx of txs) {
    if (tx.date < from || tx.date > to) continue
    const { cls, amount, currencyAmount } = reportingContribution(tx)
    if (cls === 'none' || amount === 0) continue
    // Interest is denominated in the transaction's original currency; everything else in account currency.
    const ccy = currencyAmount === 'interest' ? tx.currency : accountsById.get(tx.account_id)?.currency
    if (!ccy) {
      unconverted.push(tx.id)
      continue
    }
    const converted = convertWithLookup(amount, ccy, reporting, lookup, tx.date)
    if (converted === null) {
      unconverted.push(tx.id)
      continue
    }
    if (cls === 'income') income += converted
    else expenses += converted
  }
  return { income, expenses, net: income - expenses, unconverted }
}

/** Expense totals per category (reporting currency) for a period. Refunds reduce their category. */
export function expensesByCategory(
  txs: readonly LedgerTx[],
  accountsById: ReadonlyMap<string, Pick<Account, 'currency'>>,
  reporting: CurrencyCode,
  lookup: RateLookup,
  from: string,
  to: string,
): Map<string | null, number> {
  const out = new Map<string | null, number>()
  for (const tx of txs) {
    if (tx.date < from || tx.date > to) continue
    const { cls, amount, currencyAmount } = reportingContribution(tx)
    if (cls !== 'expense' || amount === 0) continue
    const ccy = currencyAmount === 'interest' ? tx.currency : accountsById.get(tx.account_id)?.currency
    if (!ccy) continue
    const converted = convertWithLookup(amount, ccy, reporting, lookup, tx.date)
    if (converted === null) continue
    out.set(tx.category_id, (out.get(tx.category_id) ?? 0) + converted)
  }
  return out
}
