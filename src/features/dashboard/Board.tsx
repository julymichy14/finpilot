import { ChevronRight } from 'lucide-react'
import { BoardFrame } from '@/components/BoardFrame'
import { Money } from '@/components/Money'
import { Button } from '@/components/ui/button'
import { useFormat } from '@/hooks/useFormat'
import { useI18n } from '@/i18n'
import type { BoardRow } from '@/lib/finance/board'
import type { CurrencyCode } from '@/lib/money/money'
import { cn } from '@/lib/utils'

type EventRow = Extract<BoardRow, { type: 'event' }>
type CardRow = Extract<BoardRow, { type: 'card' }>

/*
 * Phone: the whole row is the tap target (chevron = opens), so nothing reads as a status tick.
 * sm and up: an explicit verb button per row.
 */
const LEAVE_COLS =
  'grid grid-cols-[4.25rem_minmax(0,1fr)_auto_1.25rem] sm:grid-cols-[4.5rem_minmax(7.5rem,1fr)_7.25rem_6rem_5.5rem_6rem]'

export function LeavingBoard({
  rows,
  reporting,
  fromLabel,
  onRecord,
  onPayCard,
  empty,
}: {
  rows: BoardRow[]
  reporting: CurrencyCode
  /** Account the money leaves from (the board's "track"). */
  fromLabel: (row: BoardRow) => string
  onRecord: (row: EventRow) => void
  onPayCard: (row: CardRow) => void
  empty: string
}) {
  const { t } = useI18n()
  const { date } = useFormat()
  const leaving = rows.filter((r) => r.direction === 'leave')
  return (
    <BoardFrame variant="lead" id="board-leaving" title={t('overview.leaving')} aside={`${t('overview.boardWindow')} · ${t('overview.colCashAfter').toLowerCase()} ${t('overview.projected')}`}>
      <div className={cn(LEAVE_COLS, 'board-label hidden h-9 items-center gap-x-3 border-b px-4 text-muted-foreground sm:grid')} aria-hidden>
        <span>{t('overview.colDate')}</span>
        <span>{t('overview.colItem')}</span>
        <span>{t('overview.colFrom')}</span>
        <span className="text-right">{t('overview.colAmount')}</span>
        <span className="text-right">{t('overview.colCashAfter')}</span>
        <span />
      </div>
      {leaving.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul>
          {leaving.map((r) => {
            const isCard = r.type === 'card'
            const name = isCard ? t('overview.cardStatement') : r.event.name
            const from = fromLabel(r)
            const note = isCard
              ? r.lit
                ? `${r.card.name} · ${t('overview.dueBeforeIncome')}`
                : `${r.card.name} · ${t('kinds.transfer')}`
              : r.event.paidFrom === 'card'
                ? t('overview.chargedToCard')
                : r.event.reliability === 'uncertain'
                  ? t('reliability.uncertain')
                  : null
            const verb = isCard ? t('overview.payCard') : t('recurring.markPaid')
            const act = () => (isCard ? onPayCard(r) : onRecord(r))
            return (
              <li key={r.key} className={cn('relative border-b last:border-b-0', r.lit && 'board-row-enter bg-signal-wash')}>
                <div className={cn(LEAVE_COLS, 'min-h-16 items-center gap-x-3 px-4 py-2')}>
                  <span className={cn('board-fig text-xl leading-none font-semibold whitespace-nowrap uppercase sm:text-2xl', r.lit && 'text-signal-ink')}>{date(r.date, 'short')}</span>
                  <span className="min-w-0">
                    {/* Phone: the name is a button covering the row. sm and up: plain text, the verb button acts. */}
                    <button
                      type="button"
                      onClick={act}
                      aria-label={`${verb}: ${name}, ${date(r.date, 'short')}`}
                      className="line-clamp-2 text-left font-medium after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-signal sm:hidden"
                    >
                      {name}
                    </button>
                    <span className="hidden line-clamp-2 font-medium sm:block">{name}</span>
                    {(note || from) && (
                      <span className={cn('flex items-start gap-1.5 text-xs', r.lit ? 'font-semibold text-signal-ink' : 'text-muted-foreground')}>
                        {r.lit && <span className="mt-1 size-1.5 shrink-0 bg-signal" aria-hidden />}
                        <span>
                          {note}
                          {from && <span className="sm:hidden">{note ? ` · ${from}` : from}</span>}
                        </span>
                      </span>
                    )}
                  </span>
                  <span className="hidden truncate text-sm text-muted-foreground sm:block" title={from}>{from}</span>
                  <span className="text-right">
                    {r.amount !== null ? (
                      <Money minor={-r.amount} currency={reporting} className="board-fig block text-xl font-semibold" />
                    ) : (
                      <span className="text-xs text-muted-foreground">{t('recurring.unknownAmount')}</span>
                    )}
                    {r.cashAfter !== null && <Money minor={r.cashAfter} currency={reporting} tone="muted" className="block text-xs sm:hidden" />}
                  </span>
                  <span className="hidden text-right sm:block">
                    {r.cashAfter !== null && <Money minor={r.cashAfter} currency={reporting} tone={r.cashAfter < 0 ? 'negative' : 'muted'} className="text-sm" />}
                  </span>
                  <ChevronRight className="size-4 text-muted-foreground sm:hidden" aria-hidden />
                  <Button variant="outline" size="sm" onClick={act} className="relative z-10 hidden w-full sm:inline-flex" aria-label={`${verb}: ${name}`}>
                    {verb}
                  </Button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </BoardFrame>
  )
}

export function ArrivingBoard({
  rows,
  reporting,
  onRecord,
  empty,
}: {
  rows: BoardRow[]
  reporting: CurrencyCode
  onRecord: (row: EventRow) => void
  empty: string
}) {
  const { t } = useI18n()
  const { date } = useFormat()
  const arriving = rows.filter((r): r is EventRow => r.direction === 'arrive' && r.type === 'event')
  return (
    <BoardFrame id="board-arriving" title={t('overview.arriving')} aside={t('overview.boardWindow')}>
      {arriving.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul>
          {arriving.map((r) => (
            <li key={r.key} className="relative grid min-h-14 grid-cols-[4.25rem_minmax(0,1fr)_auto_1.25rem] items-center gap-x-3 border-b px-4 py-2 last:border-b-0 sm:grid-cols-[4.25rem_minmax(0,1fr)_auto_auto]">
              <span className="board-fig text-xl leading-none font-semibold whitespace-nowrap uppercase">{date(r.date, 'short')}</span>
              <span className="min-w-0">
                <button
                  type="button"
                  onClick={() => onRecord(r)}
                  aria-label={`${t('recurring.markReceived')}: ${r.event.name}, ${date(r.date, 'short')}`}
                  className="block truncate text-left font-medium after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-signal sm:hidden"
                >
                  {r.event.name}
                </button>
                <span className="hidden line-clamp-2 font-medium sm:block">{r.event.name}</span>
                {r.event.reliability !== 'confirmed' && <span className="text-xs text-muted-foreground">{t(`reliability.${r.event.reliability}`)}</span>}
              </span>
              {r.amount !== null ? (
                <Money minor={r.amount} currency={reporting} tone="positive" sign="always" className="board-fig text-lg font-semibold" />
              ) : (
                <span className="text-xs text-muted-foreground">{t('recurring.unknownAmount')}</span>
              )}
              <ChevronRight className="size-4 text-muted-foreground sm:hidden" aria-hidden />
              <Button variant="outline" size="sm" className="hidden sm:inline-flex" onClick={() => onRecord(r)} aria-label={`${t('recurring.markReceived')}: ${r.event.name}`}>
                {t('overview.record')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </BoardFrame>
  )
}

/** Phone only: the next departures inside the Platform panel, so the free amount never stands alone. */
export function NextLeavingStrip({ rows, reporting }: { rows: BoardRow[]; reporting: CurrencyCode }) {
  const { t } = useI18n()
  const { date, money } = useFormat()
  const next = rows.filter((r) => r.direction === 'leave').slice(0, 3)
  if (next.length === 0) return null
  return (
    <div className="border-t border-white/10 px-5 py-2.5 lg:hidden">
      <p className="board-label pb-1 text-board-head-foreground/60">{t('overview.nextLeaving')}</p>
      <ul className="grid gap-1 text-sm">
        {next.map((r) => (
          <li key={r.key} className={cn('grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-baseline gap-2', r.lit && 'text-signal')}>
            <span className="board-fig font-semibold uppercase">{date(r.date, 'short')}</span>
            <span className="truncate text-board-head-foreground/85">{r.type === 'card' ? t('overview.cardStatement') : r.event.name}</span>
            <span className="board-fig">{r.amount !== null ? money(-r.amount, reporting) : '—'}</span>
          </li>
        ))}
      </ul>
      <a href="#board-leaving" className="mt-1 inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-board-head-foreground hover:underline">
        {t('overview.allLeaving')} <ChevronRight className="size-3.5" aria-hidden />
      </a>
    </div>
  )
}
