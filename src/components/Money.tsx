import { useFormat } from '@/hooks/useFormat'
import type { CurrencyCode } from '@/lib/money/money'
import { cn } from '@/lib/utils'

interface MoneyProps {
  minor: number
  currency: CurrencyCode
  /** Colour positive green / negative red. */
  tone?: 'auto' | 'none' | 'positive' | 'negative' | 'muted'
  sign?: 'auto' | 'always' | 'exceptZero'
  className?: string
}

export function Money({ minor, currency, tone = 'none', sign = 'auto', className }: MoneyProps) {
  const { money } = useFormat()
  const toneClass =
    tone === 'auto'
      ? minor > 0
        ? 'text-positive'
        : minor < 0
          ? 'text-negative'
          : ''
      : tone === 'positive'
        ? 'text-positive'
        : tone === 'negative'
          ? 'text-negative'
          : tone === 'muted'
            ? 'text-muted-foreground'
            : ''
  return <span className={cn('num whitespace-nowrap', toneClass, className)}>{money(minor, currency, { signDisplay: sign })}</span>
}
