/**
 * Runs the real Supabase migrations in PGlite (Postgres compiled to WASM) against a minimal
 * emulation of Supabase's auth/storage schemas and roles, then checks RLS isolation and the
 * accounting constraints enforced by the database.
 */
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const USER_A = '00000000-0000-4000-8000-00000000000a'
const USER_B = '00000000-0000-4000-8000-00000000000b'

const SUPABASE_STUB = `
create role anon nologin;
create role authenticated nologin;
create schema auth;
create schema storage;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable
  as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable
  as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
grant usage on schema public, auth, storage to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant all on storage.objects to authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
`

let db: PGlite

async function as<T>(user: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec(user ? `set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);` : 'set role anon;')
  try {
    return await fn()
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`)
  }
}

async function createAccount(user: string, name: string, extra = ''): Promise<string> {
  const res = await as(user, () =>
    db.query<{ id: string }>(
      `insert into public.accounts (name, type, currency, opening_balance_minor, opening_balance_date${extra ? ', ' + extra.split('=')[0] : ''})
       values ($1, 'bank', 'EUR', 100000, '2030-01-01'${extra ? ', ' + extra.split('=')[1] : ''}) returning id`,
      [name],
    ),
  )
  return res.rows[0]!.id
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(SUPABASE_STUB)
  const dir = path.resolve(import.meta.dirname, '../../../supabase/migrations')
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(path.join(dir, file), 'utf8'))
  }
  await db.exec(`insert into auth.users (id, email) values ('${USER_A}', 'a@example.test'), ('${USER_B}', 'b@example.test')`)
}, 60_000)

afterAll(async () => {
  await db?.close()
})

describe('new user bootstrap', () => {
  it('creates profile, settings and generic categories', async () => {
    const res = await as(USER_A, () =>
      db.query<{ n: number }>(`select (select count(*) from public.categories)::int as n`),
    )
    expect(res.rows[0]!.n).toBeGreaterThan(10)
    const settings = await as(USER_A, () => db.query<{ cash_buffer_minor: number }>('select cash_buffer_minor from public.user_settings'))
    expect(Number(settings.rows[0]!.cash_buffer_minor)).toBe(50000)
  })
})

describe('row level security: user data isolation', () => {
  let accountA: string

  beforeAll(async () => {
    accountA = await createAccount(USER_A, 'A bank')
  })

  it('owner can read own account; another user cannot see it', async () => {
    const own = await as(USER_A, () => db.query('select id from public.accounts where id = $1', [accountA]))
    expect(own.rows).toHaveLength(1)
    const other = await as(USER_B, () => db.query('select id from public.accounts where id = $1', [accountA]))
    expect(other.rows).toHaveLength(0)
  })

  it('another user cannot update or delete it', async () => {
    const upd = await as(USER_B, () => db.query(`update public.accounts set name = 'pwned' where id = $1`, [accountA]))
    expect(upd.affectedRows).toBe(0)
    const del = await as(USER_B, () => db.query('delete from public.accounts where id = $1', [accountA]))
    expect(del.affectedRows).toBe(0)
  })

  it('cannot insert rows owned by someone else', async () => {
    await expect(
      as(USER_B, () =>
        db.query(
          `insert into public.accounts (user_id, name, type, currency, opening_balance_date) values ($1, 'x', 'bank', 'EUR', '2030-01-01')`,
          [USER_A],
        ),
      ),
    ).rejects.toThrow(/row-level security/)
  })

  it("cannot attach a transaction to another user's account (composite FK)", async () => {
    await expect(
      as(USER_B, () =>
        db.query(
          `insert into public.transactions (kind, date, account_id, amount_minor, currency, account_amount_minor)
           values ('expense', '2030-01-02', $1, 100, 'EUR', 100)`,
          [accountA],
        ),
      ),
    ).rejects.toThrow()
  })

  it('anonymous role has no access', async () => {
    await expect(as(null, () => db.query('select * from public.accounts'))).rejects.toThrow(/permission denied/)
  })

  it('audit logs are written by trigger, readable by owner, not writable by clients', async () => {
    const logs = await as(USER_A, () => db.query('select action from public.audit_logs where record_id = $1', [accountA]))
    expect(logs.rows).toContainEqual({ action: 'insert' })
    const otherLogs = await as(USER_B, () => db.query('select 1 from public.audit_logs where record_id = $1', [accountA]))
    expect(otherLogs.rows).toHaveLength(0)
    await expect(
      as(USER_A, () =>
        db.query(`insert into public.audit_logs (user_id, table_name, record_id, action) values ($1, 'accounts', $2, 'delete')`, [USER_A, accountA]),
      ),
    ).rejects.toThrow()
  })

  it('storage: users can only touch files under their own folder', async () => {
    await as(USER_A, () => db.query(`insert into storage.objects (bucket_id, name) values ('documents', $1)`, [`${USER_A}/receipt.pdf`]))
    await expect(
      as(USER_B, () => db.query(`insert into storage.objects (bucket_id, name) values ('documents', $1)`, [`${USER_A}/evil.pdf`])),
    ).rejects.toThrow(/row-level security/)
    const seen = await as(USER_B, () => db.query(`select name from storage.objects`))
    expect(seen.rows).toHaveLength(0)
  })
})

describe('accounting constraints', () => {
  let bank: string
  let cardAcc: string

  beforeAll(async () => {
    bank = await createAccount(USER_A, 'Constraint bank')
    const res = await as(USER_A, () =>
      db.query<{ id: string }>(
        `insert into public.accounts (name, type, currency, opening_balance_minor, opening_balance_date)
         values ('Card', 'credit_card', 'EUR', -30000, '2030-01-01') returning id`,
      ),
    )
    cardAcc = res.rows[0]!.id
  })

  const insertTx = (values: string, params: unknown[]) =>
    as(USER_A, () =>
      db.query(
        `insert into public.transactions (kind, date, account_id, to_account_id, amount_minor, currency, account_amount_minor, to_amount_minor, fx_rate, recurring_id, occurrence_date)
         values ${values}`,
        params,
      ),
    )

  it('accepts a card payment as a transfer', async () => {
    await expect(
      insertTx(`('transfer', '2030-01-20', $1, $2, 30000, 'EUR', 30000, 30000, null, null, null)`, [bank, cardAcc]),
    ).resolves.toBeDefined()
  })

  it('rejects a transfer without a destination or to the same account', async () => {
    await expect(insertTx(`('transfer', '2030-01-20', $1, null, 100, 'EUR', 100, 100, null, null, null)`, [bank])).rejects.toThrow()
    await expect(insertTx(`('transfer', '2030-01-20', $1, $1, 100, 'EUR', 100, 100, null, null, null)`, [bank])).rejects.toThrow()
  })

  it('rejects negative expense amounts', async () => {
    await expect(insertTx(`('expense', '2030-01-20', $1, null, -100, 'EUR', -100, null, null, null, null)`, [bank])).rejects.toThrow()
  })

  it('requires an exchange rate for a foreign-currency charge', async () => {
    await expect(insertTx(`('expense', '2030-01-20', $1, null, 2000, 'USD', 1840, null, null, null, null)`, [bank])).rejects.toThrow(/Exchange rate required/)
    await expect(insertTx(`('expense', '2030-01-20', $1, null, 2000, 'USD', 1840, null, 0.92, null, null)`, [bank])).resolves.toBeDefined()
  })

  it('prevents recording the same recurring occurrence twice', async () => {
    const rec = await as(USER_A, () =>
      db.query<{ id: string }>(
        `insert into public.recurring_transactions (kind, name, amount_minor, currency, account_id, frequency, day_of_month, start_date)
         values ('expense', 'Phone', 2000, 'EUR', $1, 'monthly', 11, '2030-01-01') returning id`,
        [bank],
      ),
    )
    const recId = rec.rows[0]!.id
    const row = `('expense', '2030-01-11', $1, null, 2000, 'EUR', 2000, null, null, $2, '2030-01-11')`
    await insertTx(row, [bank, recId])
    await expect(insertTx(row, [bank, recId])).rejects.toThrow(/duplicate key/)
  })

  it('debt repayments must split principal and interest exactly', async () => {
    const debt = await as(USER_A, () =>
      db.query<{ id: string }>(
        `insert into public.debts (creditor, currency, initial_principal_minor, start_date) values ('Fictional lender', 'EUR', 200000, '2030-01-01') returning id`,
      ),
    )
    const debtId = debt.rows[0]!.id
    const repay = (principal: number, interest: number) =>
      as(USER_A, () =>
        db.query(
          `insert into public.transactions (kind, date, account_id, amount_minor, currency, account_amount_minor, debt_id, principal_minor, interest_minor)
           values ('debt_repayment', '2030-01-21', $1, 20000, 'EUR', 20000, $2, $3, $4)`,
          [bank, debtId, principal, interest],
        ),
      )
    await expect(repay(19000, 500)).rejects.toThrow()
    await expect(repay(20000, 0)).resolves.toBeDefined()

    // Installments cannot be marked paid without confirmation or a linked transaction.
    await expect(
      as(USER_A, () =>
        db.query(`insert into public.debt_installments (debt_id, sequence, due_date, amount_minor, status) values ($1, 1, '2030-01-21', 20000, 'paid')`, [debtId]),
      ),
    ).rejects.toThrow()
    await expect(
      as(USER_A, () =>
        db.query(
          `insert into public.debt_installments (debt_id, sequence, due_date, amount_minor, status, confirmed_at) values ($1, 1, '2030-01-21', 20000, 'paid', now())`,
          [debtId],
        ),
      ),
    ).resolves.toBeDefined()
  })
})

describe('account deletion', () => {
  it('delete_my_account removes the user and cascades every owned row', async () => {
    await as(USER_B, () => db.query(`insert into public.accounts (name, type, currency, opening_balance_date) values ('B bank', 'bank', 'EUR', '2030-01-01')`))
    await as(USER_B, () => db.query('select public.delete_my_account()'))
    const users = await db.query('select 1 from auth.users where id = $1', [USER_B])
    expect(users.rows).toHaveLength(0)
    const leftovers = await db.query(
      `select (select count(*) from public.accounts where user_id = $1)::int + (select count(*) from public.categories where user_id = $1)::int as n`,
      [USER_B],
    )
    expect(leftovers.rows[0]).toEqual({ n: 0 })
    // User A is untouched.
    const a = await db.query<{ n: number }>('select count(*)::int as n from public.accounts where user_id = $1', [USER_A])
    expect(a.rows[0]!.n).toBeGreaterThan(0)
  })

  it('anonymous callers cannot invoke account deletion', async () => {
    await expect(as(null, () => db.query('select public.delete_my_account()'))).rejects.toThrow()
  })
})
