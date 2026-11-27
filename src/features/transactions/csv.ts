/**
 * CSV import/export for transactions. Amounts are exact decimal strings (no floats).
 * Text cells starting with = + - @ are prefixed with ' to prevent spreadsheet formula injection.
 */
import { isValidISODate } from '@/lib/finance/recurrence'
import { convertMinor, isCurrency, isValidRate, minorToDecimalString, parseAmount } from '@/lib/money/money'
import type { Account, Category, Insert, Transaction, TxKind } from '@/types/db'

export const CSV_COLUMNS = [
  'date', 'kind', 'status', 'account', 'to_account', 'amount', 'currency', 'fx_rate', 'account_amount', 'to_amount',
  'category', 'merchant', 'description', 'payment_method', 'tags', 'notes', 'tax_relevant',
] as const

function escapeCell(value: string, isText: boolean): string {
  let v = value
  if (isText && /^[=+\-@\t\r]/.test(v)) v = `'${v}`
  if (/[",\n\r]/.test(v)) v = `"${v.replace(/"/g, '""')}"`
  return v
}

export function transactionsToCSV(
  txs: readonly Transaction[],
  accountsById: ReadonlyMap<string, Pick<Account, 'name' | 'currency'>>,
  categoriesById: ReadonlyMap<string, Pick<Category, 'name'>>,
): string {
  const NUMERIC = new Set(['amount', 'fx_rate', 'account_amount', 'to_amount', 'date'])
  const lines = [CSV_COLUMNS.join(',')]
  for (const t of [...txs].sort((a, b) => a.date.localeCompare(b.date))) {
    const acc = accountsById.get(t.account_id)
    const to = t.to_account_id ? accountsById.get(t.to_account_id) : undefined
    const accCcy = acc?.currency ?? t.currency
    const record: Record<(typeof CSV_COLUMNS)[number], string> = {
      date: t.date,
      kind: t.kind,
      status: t.status,
      account: acc?.name ?? '',
      to_account: to?.name ?? '',
      amount: minorToDecimalString(t.amount_minor, t.currency),
      currency: t.currency,
      fx_rate: t.fx_rate ?? '',
      account_amount: minorToDecimalString(t.settled_amount_minor ?? t.account_amount_minor, accCcy),
      to_amount: t.to_amount_minor !== null && to ? minorToDecimalString(t.to_amount_minor, to.currency) : '',
      category: t.category_id ? (categoriesById.get(t.category_id)?.name ?? '') : '',
      merchant: t.merchant ?? '',
      description: t.description ?? '',
      payment_method: t.payment_method ?? '',
      tags: t.tags.join(';'),
      notes: t.notes ?? '',
      tax_relevant: t.tax_relevant ? 'true' : 'false',
    }
    lines.push(CSV_COLUMNS.map((c) => escapeCell(record[c], !NUMERIC.has(c))).join(','))
  }
  return lines.join('\n') + '\n'
}

/** RFC 4180-style parser (quoted fields, escaped quotes, CRLF). */
export function parseCSV(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  const src = text.replace(/^﻿/, '')
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"'
          i++
        } else quoted = false
      } else field += ch
      continue
    }
    if (ch === '"') quoted = true
    else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += ch
  }
  if (field !== '' || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

export interface ImportResult {
  valid: Insert<'transactions'>[]
  errors: Array<{ line: number; message: string }>
}

const IMPORT_KINDS: readonly TxKind[] = ['income', 'expense', 'refund', 'transfer']

export function mapImportRows(
  rows: string[][],
  accounts: readonly Pick<Account, 'id' | 'name' | 'currency' | 'type'>[],
  categories: readonly Pick<Category, 'id' | 'name' | 'kind'>[],
): ImportResult {
  const result: ImportResult = { valid: [], errors: [] }
  const [header, ...body] = rows
  if (!header) return result
  const idx = new Map(header.map((h, i) => [h.trim().toLowerCase(), i]))
  for (const req of ['date', 'kind', 'account', 'amount']) {
    if (!idx.has(req)) {
      result.errors.push({ line: 1, message: `Missing column: ${req}` })
      return result
    }
  }
  const accByName = new Map(accounts.map((a) => [a.name.trim().toLowerCase(), a]))
  const catByName = new Map(categories.map((c) => [`${c.kind}:${c.name.trim().toLowerCase()}`, c]))
  const get = (r: string[], col: string) => {
    const i = idx.get(col)
    const v = i === undefined ? '' : (r[i] ?? '').trim()
    return v.startsWith("'") && /^'[=+\-@]/.test(v) ? v.slice(1) : v
  }

  body.forEach((r, i) => {
    const line = i + 2
    const err = (message: string) => result.errors.push({ line, message })
    const date = get(r, 'date')
    if (!isValidISODate(date)) return err('Invalid date (use YYYY-MM-DD)')
    const kind = get(r, 'kind') as TxKind
    if (!IMPORT_KINDS.includes(kind)) return err(`Unsupported kind: ${kind || '(empty)'}`)
    const account = accByName.get(get(r, 'account').toLowerCase())
    if (!account) return err(`Unknown account: ${get(r, 'account')}`)
    const currencyRaw = get(r, 'currency') || account.currency
    if (!isCurrency(currencyRaw)) return err(`Unsupported currency: ${currencyRaw}`)
    const amount = parseAmount(get(r, 'amount'), currencyRaw)
    if (amount === null || amount <= 0) return err('Amount must be a positive number')

    let accountAmount = amount
    let fxRate: string | null = null
    if (currencyRaw !== account.currency) {
      const explicit = get(r, 'account_amount') ? parseAmount(get(r, 'account_amount'), account.currency) : null
      const rate = get(r, 'fx_rate')
      if (explicit !== null && explicit > 0) {
        accountAmount = explicit
        fxRate = rate && isValidRate(rate) ? rate : null
      } else if (rate && isValidRate(rate)) {
        fxRate = rate
        accountAmount = convertMinor(amount, rate, currencyRaw, account.currency)
      } else return err('Foreign-currency rows need fx_rate or account_amount')
      if (!fxRate) {
        // Derive an informational rate so the database rule (rate required) is satisfied.
        fxRate = (accountAmount / amount).toFixed(8)
      }
    }

    let toAccountId: string | null = null
    let toAmount: number | null = null
    if (kind === 'transfer') {
      const to = accByName.get(get(r, 'to_account').toLowerCase())
      if (!to) return err(`Unknown destination account: ${get(r, 'to_account') || '(empty)'}`)
      if (to.id === account.id) return err('Transfer source and destination are the same')
      toAccountId = to.id
      toAmount = to.currency === account.currency ? accountAmount : parseAmount(get(r, 'to_amount'), to.currency)
      if (toAmount === null || toAmount <= 0) return err('Cross-currency transfers need to_amount')
    }

    const catKind = kind === 'income' ? 'income' : 'expense'
    const catName = get(r, 'category')
    const category = catName ? catByName.get(`${catKind}:${catName.toLowerCase()}`) : undefined
    const pm = get(r, 'payment_method')
    const PMS = ['bank_transfer', 'direct_debit', 'debit_card', 'credit_card', 'cash', 'paypal', 'other']
    const status = get(r, 'status')

    result.valid.push({
      kind,
      status: (['pending', 'posted', 'refunded', 'disputed'] as const).find((s) => s === status) ?? 'posted',
      date,
      account_id: account.id,
      to_account_id: toAccountId,
      amount_minor: amount,
      currency: currencyRaw,
      fx_rate: fxRate,
      fx_date: fxRate ? date : null,
      account_amount_minor: accountAmount,
      to_amount_minor: toAmount,
      settled_amount_minor: null,
      category_id: kind === 'transfer' ? null : (category?.id ?? null),
      payment_method: PMS.includes(pm) ? (pm as Transaction['payment_method']) : account.type === 'credit_card' ? 'credit_card' : null,
      merchant: get(r, 'merchant').slice(0, 120) || null,
      description: get(r, 'description').slice(0, 500) || null,
      tags: get(r, 'tags') ? get(r, 'tags').split(/[;|]/).map((s) => s.trim()).filter(Boolean) : [],
      notes: get(r, 'notes').slice(0, 2000) || null,
      tax_relevant: /^(true|yes|1|ja|sí|si)$/i.test(get(r, 'tax_relevant')),
      tax_year: null,
      tax_category: null,
      receipt_path: null,
      recurring_id: null,
      occurrence_date: null,
      debt_id: null,
      debt_installment_id: null,
      principal_minor: null,
      interest_minor: null,
      refund_of_id: null,
      credit_card_statement_id: null,
    })
  })
  return result
}
