import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'accent' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-rtg-primary text-rtg-text-inverse border border-transparent hover:bg-rtg-primary-hover active:bg-rtg-primary-active',
  secondary:
    'bg-rtg-surface text-rtg-text border border-rtg-border-strong hover:bg-rtg-surface-muted active:bg-rtg-surface-subtle',
  accent:
    'bg-rtg-accent text-rtg-text-inverse border border-transparent hover:bg-rtg-accent-hover active:bg-[#5e4729]',
  ghost:
    'bg-transparent text-rtg-text-secondary border border-transparent hover:text-rtg-text hover:bg-rtg-surface-subtle active:bg-rtg-border',
  danger:
    'bg-rtg-danger-soft text-rtg-danger border border-rtg-danger-border hover:bg-[#fee2e2] active:bg-[#fecaca]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs gap-1.5',
  md: 'h-9 px-4 text-xs gap-2',
  lg: 'h-11 px-5 text-sm gap-2',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    loading = false,
    disabled,
    leftIcon,
    rightIcon,
    className = '',
    type = 'button',
    children,
    ...rest
  },
  ref,
) {
  const isDisabled = Boolean(disabled || loading);
  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center font-medium rounded-[6px] whitespace-nowrap shrink-0 transition-colors duration-150 disabled:opacity-55 disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {loading ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
      ) : (
        leftIcon
      )}
      <span>{children}</span>
      {!loading && rightIcon}
    </button>
  );
});
