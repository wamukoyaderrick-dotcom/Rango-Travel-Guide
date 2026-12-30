import type { CancellationPolicy } from '../types';

export function formatAed(minorUnits: number): string {
  const aed = (minorUnits / 100).toLocaleString('en-AE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `AED ${aed}`;
}

export function formatAedWhole(minorUnits: number): string {
  const aed = Math.round(minorUnits / 100).toLocaleString('en-AE', {
    maximumFractionDigits: 0,
  });
  return `AED ${aed}`;
}

export function formatBps(bps: number): string {
  return `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}%`;
}

export function formatDurationMinutes(minutes: number): string {
  if (!minutes || minutes <= 0) return '—';
  if (minutes < 60) return `${minutes} min`;
  const hrs = Math.floor(minutes / 60);
  const rem = minutes % 60;
  if (rem === 0) return hrs === 1 ? '1 hour' : `${hrs} hours`;
  return `${hrs}h ${rem}m`;
}

export function maskEmailAddress(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return '***';
  const visible = local.length <= 2 ? local.charAt(0) : local.slice(0, 2);
  return `${visible}***@${domain}`;
}

export function policyLabel(policy: CancellationPolicy): string {
  switch (policy) {
    case 'flexible_24h':
      return 'Free cancellation up to 24 hours before start';
    case 'moderate_48h':
      return '50% refund up to 48 hours before start';
    case 'non_refundable':
      return 'Non-refundable once confirmed';
  }
}

export function policyShortLabel(policy: CancellationPolicy): string {
  switch (policy) {
    case 'flexible_24h':
      return 'Flexible · 24h';
    case 'moderate_48h':
      return 'Moderate · 48h';
    case 'non_refundable':
      return 'Non-refundable';
  }
}

export function calculateRefundMinor(grossMinor: number, policy: CancellationPolicy): number {
  if (policy === 'flexible_24h') return grossMinor;
  if (policy === 'moderate_48h') return Math.round(grossMinor * 0.5);
  return 0;
}

export function randomId(prefix: string, bytes = 8): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  const hex = Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${prefix}_${hex}`;
}

export function generateBookingRef(): string {
  const arr = new Uint8Array(4);
  crypto.getRandomValues(arr);
  const code = Array.from(arr)
    .map((b) => b.toString(36).padStart(2, '0'))
    .join('')
    .toUpperCase()
    .slice(0, 6);
  return `RTG-${code}`;
}

export function formatTimestamp(value: unknown): string {
  if (!value) return '—';
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    const d = (value as { toDate: () => Date }).toDate();
    return d.toLocaleString('en-AE', {
      timeZone: 'Asia/Dubai',
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  }
  if (typeof value === 'string') {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleString('en-AE', {
        timeZone: 'Asia/Dubai',
        dateStyle: 'medium',
        timeStyle: 'short',
      });
    }
  }
  return '—';
}

export function isActivityLive(status: string): boolean {
  return status === 'approved' || status === 'published';
}

export function statusColorClasses(status: string): string {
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
    return 'text-[#166534]';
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
      'draft',
      'changes_requested',
      'maintenance',
      'inactive',
    ].includes(s)
  ) {
    return 'text-[#B45309]';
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
    return 'text-[#B91C1C]';
  }
  return 'text-[#555E6B]';
}

export function humanizeStatus(status: string): string {
  if (status === 'pending_review') return 'Pending Approval';
  if (status === 'pending_approval') return 'Pending Approval';
  return status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function addDaysIsoDate(daysAhead: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysAhead);
  return d.toISOString().slice(0, 10);
}

/**
 * Strips potentially unsafe URL schemes when rendering external links/embeds.
 */
export function safeHttpUrl(url?: string): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

export function getVideoEmbedUrl(rawUrl?: string): string | null {
  const safe = safeHttpUrl(rawUrl);
  if (!safe) return null;
  try {
    const u = new URL(safe);
    if (u.hostname.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{6,20}$/.test(v)) {
        return `https://www.youtube.com/embed/${v}`;
      }
    }
    if (u.hostname === 'youtu.be') {
      const id = u.pathname.replace('/', '');
      if (/^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
        return `https://www.youtube.com/embed/${id}`;
      }
    }
    if (u.hostname.includes('vimeo.com')) {
      const id = u.pathname.split('/').filter(Boolean).pop() || '';
      if (/^\d{6,15}$/.test(id)) {
        return `https://player.vimeo.com/video/${id}`;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
