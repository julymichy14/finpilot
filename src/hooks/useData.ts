import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/app/auth'
import type { SettingsPatch } from '@/services/data/store'
import type { Insert, Patch, TableName } from '@/types/db'

export const qk = {
  table: (t: TableName) => ['table', t] as const,
  settings: ['settings'] as const,
  profile: ['profile'] as const,
}

export function useTable<T extends TableName>(table: T, enabled = true) {
  const { store, user } = useAuth()
  return useQuery({
    queryKey: qk.table(table),
    queryFn: () => store.list(table),
    enabled: enabled && Boolean(user),
  })
}

export const useAccounts = () => useTable('accounts')
export const useCreditCards = () => useTable('credit_cards')
export const useCategories = () => useTable('categories')
export const useTransactions = () => useTable('transactions')
export const useRecurring = () => useTable('recurring_transactions')
export const useRates = () => useTable('exchange_rates')

export function useSettings() {
  const { store, user } = useAuth()
  return useQuery({ queryKey: qk.settings, queryFn: () => store.getSettings(), enabled: Boolean(user) })
}

export function useProfile() {
  const { store, user } = useAuth()
  return useQuery({ queryKey: qk.profile, queryFn: () => store.getProfile(), enabled: Boolean(user) })
}

/** Tables whose cached data must be refreshed after writing to `table` (audit logs are written by triggers). */
const RELATED: Partial<Record<TableName, TableName[]>> = {
  accounts: ['audit_logs', 'credit_cards'],
  transactions: ['audit_logs'],
  credit_cards: ['audit_logs'],
}

export function useTableMutations<T extends TableName>(table: T) {
  const { store } = useAuth()
  const qc = useQueryClient()
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: qk.table(table) })
    for (const t of RELATED[table] ?? []) qc.invalidateQueries({ queryKey: qk.table(t) })
  }
  return {
    insert: useMutation({ mutationFn: (rows: Insert<T>[]) => store.insert(table, rows), onSuccess: invalidate }),
    update: useMutation({ mutationFn: ({ id, patch }: { id: string; patch: Patch<T> }) => store.update(table, id, patch), onSuccess: invalidate }),
    remove: useMutation({ mutationFn: (id: string) => store.remove(table, id), onSuccess: invalidate }),
  }
}

export function useUpdateSettings() {
  const { store } = useAuth()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (patch: SettingsPatch) => store.updateSettings(patch),
    onSuccess: (data) => qc.setQueryData(qk.settings, data),
  })
}

export function useUpdateProfile() {
  const { store } = useAuth()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (display_name: string | null) => store.updateProfile({ display_name }),
    onSuccess: (data) => qc.setQueryData(qk.profile, data),
  })
}
