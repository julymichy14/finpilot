import type { SupabaseClient } from '@supabase/supabase-js'
import type { Insert, Patch, Profile, Row, TableName, UserSettings } from '@/types/db'
import { DataError, EXPORT_TABLES, type DataStore, type SettingsPatch } from './store'

const PAGE = 1000

/** Postgres numeric arrives as a JSON number; keep rates as exact-ish decimal strings in the app. */
function normalize<T>(table: TableName | string, row: T): T {
  const r = row as Record<string, unknown>
  if (table === 'transactions' && r.fx_rate !== null && r.fx_rate !== undefined) r.fx_rate = String(r.fx_rate)
  if (table === 'exchange_rates' && r.rate !== undefined) r.rate = String(r.rate)
  return row
}

function fail(error: { message: string; code?: string } | null): never {
  // Do not log payloads: they may contain financial data.
  throw new DataError(error?.message ?? 'Unknown database error', error?.code)
}

export function createSupabaseStore(client: SupabaseClient): DataStore {
  const uid = async () => {
    const { data } = await client.auth.getSession()
    const id = data.session?.user.id
    if (!id) throw new DataError('Not signed in', 'auth')
    return id
  }

  async function listAll(table: string): Promise<unknown[]> {
    const out: unknown[] = []
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await client
        .from(table)
        .select('*')
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, from + PAGE - 1)
      if (error) fail(error)
      out.push(...(data ?? []).map((r) => normalize(table, r)))
      if (!data || data.length < PAGE) break
    }
    return out
  }

  return {
    mode: 'supabase',
    async list<T extends TableName>(table: T) {
      return (await listAll(table)) as Row<T>[]
    },
    async insert<T extends TableName>(table: T, rows: Insert<T>[]) {
      const { data, error } = await client.from(table).insert(rows as never).select('*')
      if (error) fail(error)
      return (data ?? []).map((r) => normalize(table, r)) as Row<T>[]
    },
    async update<T extends TableName>(table: T, id: string, patch: Patch<T>) {
      const { data, error } = await client.from(table).update(patch as never).eq('id', id).select('*').single()
      if (error) fail(error)
      return normalize(table, data) as Row<T>
    },
    async remove(table, id) {
      const { error } = await client.from(table).delete().eq('id', id)
      if (error) fail(error)
    },
    async getSettings() {
      const { data, error } = await client.from('user_settings').select('*').single()
      if (error) fail(error)
      return data as UserSettings
    },
    async updateSettings(patch: SettingsPatch) {
      const id = await uid()
      const { data, error } = await client.from('user_settings').update(patch).eq('user_id', id).select('*').single()
      if (error) fail(error)
      return data as UserSettings
    },
    async getProfile() {
      const { data, error } = await client.from('profiles').select('*').single()
      if (error) fail(error)
      return data as Profile
    },
    async updateProfile(patch) {
      const id = await uid()
      const { data, error } = await client.from('profiles').update(patch).eq('id', id).select('*').single()
      if (error) fail(error)
      return data as Profile
    },
    async exportAll() {
      const out: Record<string, unknown[]> = {}
      out.profile = [await this.getProfile()]
      out.user_settings = [await this.getSettings()]
      for (const t of EXPORT_TABLES) out[t] = await listAll(t)
      return out
    },
    async deleteAccount() {
      const id = await uid()
      // Remove stored documents first (storage rows are not cascaded by the database).
      const { data: files } = await client.storage.from('documents').list(id, { limit: 1000 })
      if (files && files.length > 0) {
        await client.storage.from('documents').remove(files.map((f) => `${id}/${f.name}`))
      }
      const { error } = await client.rpc('delete_my_account')
      if (error) fail(error)
      await client.auth.signOut()
    },
  }
}
