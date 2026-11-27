import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * Board containers. One family, three weights:
 *  lead  – the departure board itself: tall ink head, large title (one per screen)
 *  board – timetable boards: ink head
 *  quiet – supporting lists: no ink cap, a heavy ink rule under a smaller title
 */
export function BoardFrame({
  title,
  aside,
  children,
  className,
  id,
  variant = 'board',
}: {
  title: string
  aside?: ReactNode
  children: ReactNode
  className?: string
  id?: string
  variant?: 'lead' | 'board' | 'quiet'
}) {
  if (variant === 'quiet') {
    return (
      <section className={className} aria-labelledby={id}>
        <header className="flex min-h-10 items-center justify-between gap-3 border-b-2 border-foreground px-1 py-1">
          <h2 id={id} className="text-base leading-tight font-semibold tracking-wide uppercase">
            {title}
          </h2>
          {aside && <div className="text-right text-xs text-muted-foreground">{aside}</div>}
        </header>
        {children}
      </section>
    )
  }
  const lead = variant === 'lead'
  return (
    <section className={cn('overflow-hidden rounded-[var(--radius)] border bg-card', className)} aria-labelledby={id}>
      <header
        className={cn(
          'flex items-center justify-between gap-3 bg-board-head px-4 text-board-head-foreground',
          lead ? 'min-h-14 border-b-[3px] border-input py-2.5' : 'min-h-11 py-2',
        )}
      >
        <h2 id={id} className={cn('scroll-mt-20 leading-tight font-semibold tracking-wide uppercase', lead ? 'text-2xl' : 'text-lg')}>
          {title}
        </h2>
        {aside && <div className="text-right text-xs text-board-head-foreground/75">{aside}</div>}
      </header>
      {children}
    </section>
  )
}
