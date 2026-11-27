export function Logo({ className = 'size-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="8" className="fill-primary" />
      <path d="M8 21.5 13.5 16l4 3.5L24 11" fill="none" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="stroke-primary-foreground" />
      <circle cx="24" cy="11" r="2.2" className="fill-primary-foreground" />
    </svg>
  )
}
