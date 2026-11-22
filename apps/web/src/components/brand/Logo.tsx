import { cn } from '@/lib/cn';

/** The House X word mark: Outfit extra-bold, with a bold cross for the X. */
export function Logo({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 font-display text-[1.65rem] font-extrabold leading-none',
        className,
      )}
    >
      House
      <svg viewBox="0 0 24 24" className="h-[0.8em] w-[0.8em]" aria-hidden="true">
        <path d="M5 5 L19 19 M19 5 L5 19" stroke="currentColor" strokeWidth="4.2" strokeLinecap="round" />
      </svg>
    </span>
  );
}
