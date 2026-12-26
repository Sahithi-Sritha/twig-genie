export function Mark({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" fill="none">
      <rect width="32" height="32" rx="9" fill="var(--color-leaf-deep)" />
      <path d="M9 12h14" stroke="var(--color-turmeric)" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M16 12v12" stroke="var(--color-paper-3)" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="23.5" cy="21.5" r="2.6" fill="var(--color-tomato)" />
    </svg>
  );
}

export function Wordmark({ light = false }: { light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <Mark />
      <span className={`font-display text-[1.35rem] font-semibold tracking-tight ${light ? 'text-paper-3' : 'text-ink'}`}>
        twiggy <span className={light ? 'text-turmeric' : 'text-leaf'}>genie</span>
      </span>
    </span>
  );
}
