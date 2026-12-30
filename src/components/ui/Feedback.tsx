import type { ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info, Loader2, TriangleAlert, X } from 'lucide-react';

export type AlertTone = 'success' | 'warning' | 'error' | 'info';

const ALERT_STYLES: Record<AlertTone, { wrap: string; icon: typeof Info }> = {
  success: {
    wrap: 'bg-rtg-success-soft border-rtg-success-border text-rtg-success',
    icon: CheckCircle2,
  },
  warning: {
    wrap: 'bg-rtg-warning-soft border-rtg-warning-border text-rtg-warning',
    icon: TriangleAlert,
  },
  error: {
    wrap: 'bg-rtg-danger-soft border-rtg-danger-border text-rtg-danger',
    icon: AlertCircle,
  },
  info: {
    wrap: 'bg-rtg-info-soft border-rtg-info-border text-rtg-info',
    icon: Info,
  },
};

interface AlertProps {
  tone: AlertTone;
  title?: string;
  children: ReactNode;
  onDismiss?: () => void;
  className?: string;
}

export function Alert({ tone, title, children, onDismiss, className = '' }: AlertProps) {
  const { wrap, icon: Icon } = ALERT_STYLES[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-2.5 border rounded-[6px] px-4 py-3 text-xs leading-relaxed ${wrap} ${className}`}
    >
      <Icon className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="flex-1 min-w-0">
        {title && <p className="font-semibold mb-0.5">{title}</p>}
        <div>{children}</div>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss message"
          className="p-0.5 opacity-70 hover:opacity-100 shrink-0"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ icon, title, description, action, className = '' }: EmptyStateProps) {
  return (
    <div className={`py-10 px-6 text-center max-w-md mx-auto space-y-2.5 ${className}`}>
      {icon && (
        <div className="w-10 h-10 rounded-[6px] bg-rtg-surface-subtle border border-rtg-border flex items-center justify-center mx-auto text-rtg-accent">
          {icon}
        </div>
      )}
      <h3 className="text-sm font-semibold text-rtg-text">{title}</h3>
      <p className="text-xs text-rtg-text-muted leading-relaxed">{description}</p>
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`bg-rtg-surface-subtle animate-pulse rounded-[4px] ${className}`}
    />
  );
}

export function LoadingSpinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div role="status" className="inline-flex items-center gap-2 text-xs text-rtg-text-muted">
      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
