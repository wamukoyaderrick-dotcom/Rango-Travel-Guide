import { AlertCircle, CheckCircle2, Clock, MinusCircle, PauseCircle } from 'lucide-react';
import { humanizeStatus } from '../../lib/format';

export type SemanticTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export function getStatusTone(status: string): SemanticTone {
  const s = status.toLowerCase();
  if (
    [
      'approved',
      'published',
      'confirmed',
      'valid',
      'paid',
      'refunded',
      'checked_in',
      'logged_sandbox',
      'sandbox_paid',
      'active',
    ].includes(s)
  ) {
    return 'success';
  }
  if (
    [
      'pending',
      'pending_review',
      'pending_approval',
      'requested',
      'under_review',
      'queued',
      'refund_pending',
      'changes_requested',
      'maintenance',
      'inactive',
    ].includes(s)
  ) {
    return 'warning';
  }
  if (['draft'].includes(s)) {
    return 'info';
  }
  if (
    [
      'rejected',
      'suspended',
      'cancelled',
      'failed',
      'revoked',
      'expired',
      'closed',
      'paused',
      'archived',
      'retired',
    ].includes(s)
  ) {
    return 'danger';
  }
  return 'neutral';
}

const TONE_CLASSES: Record<SemanticTone, string> = {
  success: 'bg-rtg-success-soft text-rtg-success border-rtg-success-border',
  warning: 'bg-rtg-warning-soft text-rtg-warning border-rtg-warning-border',
  danger: 'bg-rtg-danger-soft text-rtg-danger border-rtg-danger-border',
  info: 'bg-rtg-info-soft text-rtg-info border-rtg-info-border',
  neutral: 'bg-rtg-neutral-soft text-rtg-neutral border-rtg-neutral-border',
};

function StatusIcon({ tone, status }: { tone: SemanticTone; status: string }) {
  const cls = 'w-3 h-3 shrink-0';
  if (status.toLowerCase() === 'paused') return <PauseCircle className={cls} aria-hidden="true" />;
  switch (tone) {
    case 'success':
      return <CheckCircle2 className={cls} aria-hidden="true" />;
    case 'warning':
      return <Clock className={cls} aria-hidden="true" />;
    case 'danger':
      return <AlertCircle className={cls} aria-hidden="true" />;
    case 'info':
      return <MinusCircle className={cls} aria-hidden="true" />;
    default:
      return null;
  }
}

interface StatusBadgeProps {
  status: string;
  label?: string;
  tone?: SemanticTone;
  className?: string;
}

export function StatusBadge({ status, label, tone, className = '' }: StatusBadgeProps) {
  const resolvedTone = tone || getStatusTone(status);
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-medium border rounded-[4px] whitespace-nowrap ${TONE_CLASSES[resolvedTone]} ${className}`}
    >
      <StatusIcon tone={resolvedTone} status={status} />
      <span>{label || humanizeStatus(status)}</span>
    </span>
  );
}
