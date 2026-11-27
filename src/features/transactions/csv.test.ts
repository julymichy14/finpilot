import { describe, expect, it } from 'vitest'
import type { Account, Category, Transaction } from '@/types/db'
import { mapImportRows, parseCSV, transactionsToCSV } from './csv'

const accounts = [
  { id: 'a1', name: 'Demo Bank', currency: 'EUR', type: 'bank' },
  { id: 'a2', name: 'Demo Card', currency: 'EUR', type: 'credit_card' },
  { id: 'a3', name: 'Dollar Wallet', currency: 'USD', type: 'bank' },
] as Pick<Account, 'id' | 'name' | 'currency' | 'type'>[]
const categories = [{ id: 'c1', name: 'Groceries', kind: 'expense' }] as Pick<Category, 'id' | 'name' | 'kind'>[]

describe('parseCSV', () => {
  it('handles quotes, escaped quotes, commas and CRLF', () => {
    expect(parseCSV('a,b\r\n"x, y","say ""hi"""\n')).toEqual([['a', 'b'], ['x, y', 'say "hi"']])
  })
})

describe('export', () => {
  it('writes exact decimals and neutralises formula injection', () => {
    const tx = {
      id: 't1', date: '2030-01-05', kind: 'expense', status: 'posted', account_id: 'a2', to_account_id: null,
      amount_minor: 4599, currency: 'EUR', fx_rate: null, account_amount_minor: 4599, settled_amount_minor: null,
      to_amount_minor: null, category_id: 'c1', merchant: '=HYPERLINK("evil")', description: null, payment_method: 'credit_card',
      tags: ['food'], notes: null, tax_relevant: false,
    } as unknown as Transaction
    const csv = transactionsToCSV([tx], new Map(accounts.map((a) => [a.id, a])), new Map(categories.map((c) => [c.id, c])))
    const [, row] = parseCSV(csv)
    expect(row).toContain('45.99')
    expect(row).toContain(`'=HYPERLINK("evil")`)
  })
})

describe('import', () => {
  const header = 'date,kind,account,to_account,amount,currency,fx_rate,category,merchant'
  it('maps valid rows and matches accounts/categories by name', () => {
    const rows = parseCSV(`${header}\n2030-01-05,expense,demo card,,45.99,,,groceries,Shop`)
    const { valid, errors } = mapImportRows(rows, accounts, categories)
    expect(errors).toEqual([])
    expect(valid[0]).toMatchObject({ kind: 'expense', account_id: 'a2', amount_minor: 4599, category_id: 'c1', payment_method: 'credit_card' })
  })
  it('converts foreign-currency rows with a rate', () => {
    const rows = parseCSV(`${header}\n2030-01-05,expense,Demo Bank,,20.00,USD,0.92,,AI tool`)
    const { valid } = mapImportRows(rows, accounts, categories)
    expect(valid[0]).toMatchObject({ amount_minor: 2000, currency: 'USD', account_amount_minor: 1840, fx_rate: '0.92' })
  })
  it('imports transfers and rejects bad rows with line numbers', () => {
    const rows = parseCSV(
      `${header}\n2030-01-20,transfer,Demo Bank,Demo Card,300,,,,\n2030-13-01,expense,Demo Bank,,1,,,,\n2030-01-01,expense,Nope,,1,,,,\n2030-01-01,expense,Demo Bank,,-5,,,,\n2030-01-01,expense,Demo Bank,,5,USD,,,`,
    )
    const { valid, errors } = mapImportRows(rows, accounts, categories)
    expect(valid).toHaveLength(1)
    expect(valid[0]).toMatchObject({ kind: 'transfer', to_account_id: 'a2', to_amount_minor: 30000 })
    expect(errors.map((e) => e.line)).toEqual([3, 4, 5, 6])
  })
  it('requires core columns', () => {
    expect(mapImportRows(parseCSV('date,amount\n2030-01-01,1'), accounts, categories).errors[0]?.message).toMatch(/Missing column/)
  })
})
