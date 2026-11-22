import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';
import { Spinner } from './Spinner';

type Variant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'link';
type Size = 'sm' | 'md' | 'lg';

const variants: Record<Variant, string> = {
  // House X: green pill buttons with white text; secondary is an outlined pill
  primary: 'bg-accent text-white hover:bg-accent-strong disabled:bg-accent/40',
  accent: 'bg-accent text-white hover:bg-accent-strong disabled:bg-accent/40',
  secondary:
    'border border-line bg-surface text-ink hover:border-ink/40 hover:bg-soft disabled:border-line disabled:text-ink/40',
  ghost: 'bg-transparent text-ink hover:bg-ink/5 disabled:text-ink/40',
  link: 'h-auto bg-transparent px-0 text-ink underline-offset-4 hover:underline disabled:text-ink/40',
};

const sizes: Record<Size, string> = {
  sm: 'h-9 rounded-full px-4 text-sm',
  md: 'h-11 rounded-full px-6 text-[15px]',
  lg: 'h-[52px] rounded-full px-8 text-base',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  /** Orange arrow after the label (Roofit link style). */
  trailingArrow?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    loading = false,
    trailingArrow = false,
    className,
    children,
    disabled,
    type = 'button',
    ...rest
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex select-none items-center justify-center gap-2 font-semibold transition-colors disabled:cursor-not-allowed',
        sizes[size],
        variants[variant],
        className,
      )}
      {...rest}
    >
      {loading && <Spinner />}
      {children}
      {trailingArrow && (
        <svg className="h-5 w-5 text-current" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M4 12h15m-6-6 6 6-6 6"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </button>
  );
});
