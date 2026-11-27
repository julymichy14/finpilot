import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { refundPreset, TransactionForm, type TxPreset } from '@/features/transactions/TransactionForm'
import { useI18n } from '@/i18n'
import type { Transaction } from '@/types/db'

interface OpenArgs {
  existing?: Transaction
  preset?: TxPreset
}

const Ctx = createContext<{ openTransaction: (args?: OpenArgs) => void } | null>(null)

/** One app-wide transaction dialog, reachable from the bottom nav, overview and lists. */
export function QuickAddProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const [state, setState] = useState<{ open: boolean; key: number } & OpenArgs>({ open: false, key: 0 })
  const openTransaction = useCallback((args: OpenArgs = {}) => setState((s) => ({ open: true, key: s.key + 1, ...args })), [])
  const close = () => setState((s) => ({ ...s, open: false }))
  const value = useMemo(() => ({ openTransaction }), [openTransaction])

  return (
    <Ctx.Provider value={value}>
      {children}
      <Dialog open={state.open} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{state.existing ? t('transactions.editTitle') : t('transactions.newTitle')}</DialogTitle>
            <DialogDescription className="sr-only">{t('transactions.subtitle')}</DialogDescription>
          </DialogHeader>
          {state.open && <TransactionForm
              key={state.key}
              existing={state.existing}
              preset={state.preset}
              onDone={close}
              onRefund={(tx) => openTransaction({ preset: refundPreset(tx) })}
            />}
        </DialogContent>
      </Dialog>
    </Ctx.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useQuickAdd() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useQuickAdd must be used inside QuickAddProvider')
  return ctx
}
