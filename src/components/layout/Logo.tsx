/** FinPilot mark: a signal-orange plate with a rising route line, like a platform sign. */
export function Logo({ className = 'size-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="3" className="fill-signal" />
      <path d="M7 22.5h6.5l5-9H25" fill="none" strokeWidth="2.8" strokeLinecap="square" strokeLinejoin="miter" stroke="#131518" />
      <path d="M21.5 10 25 13.5 21.5 17" fill="none" strokeWidth="2.8" strokeLinecap="square" stroke="#131518" />
    </svg>
  )
}
