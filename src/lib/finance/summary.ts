/**
 * Financial position summary: keeps the distinct balance concepts separate so no liability is
 * subtracted twice.
 *
 *  actual balances      – what each account holds right now (signed, account currency)
 *  liquidity            – asset accounts converted to the reporting currency
 *  accessible liquidity – liquidity the user can spend domestically (excludes accounts flagged
 *                         as not available, foreign-currency accounts unless enabled, emergency fund)
 *  card reserve         – full outstanding credit card balance (statement paid in full) — counted
 *                         once, here, and never again as an expense or commitment
 *  committed            – bills and installments due before the next income (excluding anything
 *                         that is already inside the card balance)
 *  reserved savings     – money earmarked for goals (an allocation, not an expense)
 *  cash buffer          – user-configured minimum to keep untouched
 *  available to spend   = accessible liquidity − card reserve − committed − reserved − buffer
 *  net position         = all assets − card debt − other debts
 */
import { convertWithLookup, type RateLookup } from '@/lib/currency/rates'
import type { CurrencyCode } from '@/lib/money/money'
import { ASSET_TYPES, cardOutstanding, type LedgerAccount } from './ledger'

export interface Commitment {
  label: string
  date: string
  /** Amount in the reporting currency (positive outflow). */
  amount: number
  /** 'card' commitments are charged to a credit card; they still need cash later, so they count once. */
  paidFrom: 'cash' | 'card'
  kind: 'bill' | 'debt_installment' | 'card_payment' | 'one_time'
}

export interface IncomeEvent {
  label: string
  date: string
  amount: number
  reliable: boolean
}

export interface CardDue {
  accountId: string
  dueDate: string | null
}

export interface SummaryInput {
  today: string
  reporting: CurrencyCode
  accounts: readonly LedgerAccount[]
  balances: ReadonlyMap<string, number>
  lookup: RateLookup
  cashBuffer: number
  countForeignInAvailable: boolean
  /** Upcoming outflows (bills, installments) — must NOT include credit card statement payments. */
  commitments?: readonly Commitment[]
  incomes?: readonly IncomeEvent[]
  cardDues?: readonly CardDue[]
  reservedSavings?: number
  otherDebts?: number
}

export type SummaryWarning =
  | { type: 'missing_rate'; accountId: string; currency: CurrencyCode }
  | { type: 'card_due_before_income'; accountId: string; dueDate: string; incomeDate: string | null }
  | { type: 'card_unfunded'; shortfall: number }
  | { type: 'below_buffer'; shortfall: number }
  | { type: 'negative_available'; amount: number }

export interface FinancialSummary {
  liquidity: number
  accessibleLiquidity: number
  excludedLiquidity: number
  emergencyFund: number
  cardOutstanding: number
  cardReserve: number
  committedBeforeIncome: number
  commitmentsCounted: Commitment[]
  reservedSavings: number
  cashBuffer: number
  availableToSpend: number
  otherDebts: number
  totalLiabilities: number
  netPosition: number
  nextIncome: IncomeEvent | null
  warnings: SummaryWarning[]
}

export function summarize(input: SummaryInput): FinancialSummary {
  const warnings: SummaryWarning[] = []
  let liquidity = 0
  let accessible = 0
  let excluded = 0
  let emergency = 0
  let cardOwed = 0

  for (const a of input.accounts) {
    if (a.archived_at) continue
    const bal = input.balances.get(a.id) ?? 0
    if (a.type === 'credit_card') {
      const owed = cardOutstanding(bal)
      const conv = convertWithLookup(owed, a.currency, input.reporting, input.lookup, input.today)
      if (conv === null) warnings.push({ type: 'missing_rate', accountId: a.id, currency: a.currency })
      else cardOwed += conv
      // A card in credit (overpaid) is an asset, but not spendable cash: ignore for available.
      continue
    }
    if (!ASSET_TYPES.includes(a.type)) continue
    const conv = convertWithLookup(bal, a.currency, input.reporting, input.lookup, input.today)
    if (conv === null) {
      warnings.push({ type: 'missing_rate', accountId: a.id, currency: a.currency })
      continue
    }
    liquidity += conv
    const isForeign = a.currency !== input.reporting
    if (a.is_emergency_fund) {
      emergency += conv
    } else if (a.include_in_available === false || (isForeign && !input.countForeignInAvailable)) {
      excluded += conv
    } else {
      accessible += conv
    }
  }

  const incomes = [...(input.incomes ?? [])].filter((i) => i.date > input.today).sort((a, b) => a.date.localeCompare(b.date))
  const nextIncome = incomes.find((i) => i.reliable) ?? null
  const horizon = nextIncome?.date ?? null

  // Bills due on or before the next reliable income day are already spoken for (if it's the same
  // day, assume the bill may leave before the money arrives).
  const commitmentsCounted = (input.commitments ?? []).filter(
    (c) => c.kind !== 'card_payment' && c.date >= input.today && (horizon === null || c.date <= horizon),
  )
  const committed = commitmentsCounted.reduce((s, c) => s + c.amount, 0)

  const reserved = input.reservedSavings ?? 0
  const cardReserve = cardOwed
  const availableToSpend = accessible - cardReserve - committed - reserved - input.cashBuffer

  for (const due of input.cardDues ?? []) {
    if (!due.dueDate || due.dueDate < input.today) continue
    if (horizon === null || due.dueDate <= horizon) {
      warnings.push({ type: 'card_due_before_income', accountId: due.accountId, dueDate: due.dueDate, incomeDate: horizon })
    }
  }
  if (cardReserve > accessible) warnings.push({ type: 'card_unfunded', shortfall: cardReserve - accessible })
  const afterObligations = accessible - cardReserve - committed - reserved
  if (afterObligations < input.cashBuffer) {
    warnings.push({ type: 'below_buffer', shortfall: input.cashBuffer - afterObligations })
  }
  if (availableToSpend < 0) warnings.push({ type: 'negative_available', amount: availableToSpend })

  const otherDebts = input.otherDebts ?? 0
  const totalLiabilities = cardOwed + otherDebts
  return {
    liquidity,
    accessibleLiquidity: accessible,
    excludedLiquidity: excluded,
    emergencyFund: emergency,
    cardOutstanding: cardOwed,
    cardReserve,
    committedBeforeIncome: committed,
    commitmentsCounted,
    reservedSavings: reserved,
    cashBuffer: input.cashBuffer,
    availableToSpend,
    otherDebts,
    totalLiabilities,
    netPosition: liquidity - totalLiabilities,
    nextIncome,
    warnings,
  }
}
