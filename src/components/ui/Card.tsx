import type { ReactNode } from 'react';

interface CardProps {
  children: ReactNode;
  className?: string;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const PAD_CLASSES = {
  none: '',
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-6',
};

export function Card({ children, className = '', padding = 'md' }: CardProps) {
  return (
    <div
      className={`bg-rtg-surface border border-rtg-border rounded-[6px] ${PAD_CLASSES[padding]} ${className}`}
    >
      {children}
    </div>
  );
}

interface CardHeaderProps {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export function CardHeader({ title, description, action, className = '' }: CardHeaderProps) {
  return (
    <div
      className={`flex flex-wrap items-start justify-between gap-3 border-b border-rtg-border pb-3.5 mb-4 ${className}`}
    >
      <div>
        <h2 className="text-sm font-semibold text-rtg-text">{title}</h2>
        {description && <p className="text-xs text-rtg-text-muted mt-0.5">{description}</p>}
      </div>
      {action && <div className="shrink-0 flex items-center gap-2">{action}</div>}
    </div>
  );
}

interface KpiCardProps {
  label: string;
  value: string | number;
  hint?: string;
  tone?: 'default' | 'success' | 'warning' | 'danger' | 'accent';
  action?: ReactNode;
}

const VALUE_TONE: Record<NonNullable<KpiCardProps['tone']>, string> = {
  default: 'text-rtg-text',
  success: 'text-rtg-success',
  warning: 'text-rtg-warning',
  danger: 'text-rtg-danger',
  accent: 'text-rtg-accent',
};

export function KpiCard({ label, value, hint, tone = 'default', action }: KpiCardProps) {
  return (
    <div className="bg-rtg-surface p-5 flex flex-col justify-between gap-2 min-w-0">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-rtg-text-muted">{label}</p>
        {action}
      </div>
      <p className={`font-mono text-2xl font-semibold tabular-nums truncate ${VALUE_TONE[tone]}`}>
        {value}
      </p>
      {hint && <p className="text-[11px] text-rtg-text-secondary leading-snug">{hint}</p>}
    </div>
  );
}
