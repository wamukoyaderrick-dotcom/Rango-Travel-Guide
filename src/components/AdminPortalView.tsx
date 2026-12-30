import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  Database,
  Download,
  Eye,
  LayoutDashboard,
  Mail,
  RefreshCw,
  Shield,
  SlidersHorizontal,
  Users,
  Wallet,
} from 'lucide-react';
import type {
  ActivityMediaItem,
  ActivityOption,
  ActivityRecord,
  ActivityRevision,
  ActivityStatus,
  AdminInvite,
  AdminRecord,
  AdminRole,
  AuditEvent,
  BookingRecord,
  CommissionRule,
  InventoryResource,
  LedgerEntry,
  NotificationRecord,
  RefundRecord,
  SettlementRecord,
  SupplierRecord,
} from '../types';
import { useAuth } from '../contexts/AuthContext';
import {
  adminReviewActivity,
  fetchActivityBundle,
  seedYoushWatersportsTestData,
} from '../lib/activityConfigService';
import {
  adminCreateInvite,
  adminRemoveAdmin,
  adminRetryNotification,
  adminRevokeInvite,
  adminSaveCommissionRule,
  adminUpdateAdminRole,
  adminUpdateRefundStatus,
  adminUpdateSettlementStatus,
  adminUpdateSupplierStatus,
  fetchAdminDashboardData,
  seedSampleMarketplace,
} from '../lib/marketplaceService';
import { formatAed, formatBps, formatTimestamp, humanizeStatus } from '../lib/format';
import { ActivityPreviewCard } from './activity-config/ActivityPreviewCard';
import {
  Alert,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Input,
  KpiCard,
  Modal,
  PageHeader,
  SearchInput,
  Select,
  StatusBadge,
} from './ui';

type AdminTab =
  | 'overview'
  | 'suppliers'
  | 'activities'
  | 'bookings'
  | 'finance'
  | 'rules'
  | 'admins'
  | 'emails'
  | 'audit';

interface HealthStatusPayload {
  mode: string;
  appUrl?: string;
  emailDelivery: string;
  emailProvider?: string;
  emailFromConfigured?: boolean;
  emailKeyConfigured?: boolean;
  mediaStorage: string;
  paymentProvider?: string;
  webhookSecretConfigured?: boolean;
  qrSecretConfigured?: boolean;
  analyticsConfigured?: boolean;
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '').replace(/\r?\n/g, ' ');
  if (/[",]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsvFile(filename: string, headers: string[], rows: unknown[][]): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function AdminPortalView() {
  const { user, adminRecord, pendingInvite, acceptPendingInvite, openAuthModal } = useAuth();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [activities, setActivities] = useState<ActivityRecord[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [refunds, setRefunds] = useState<RefundRecord[]>([]);
  const [settlements, setSettlements] = useState<SettlementRecord[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [invites, setInvites] = useState<AdminInvite[]>([]);
  const [admins, setAdmins] = useState<AdminRecord[]>([]);
  const [rule, setRule] = useState<CommissionRule | null>(null);

  // Filters
  const [supplierSearch, setSupplierSearch] = useState('');
  const [activitySearch, setActivitySearch] = useState('');
  const [bookingSearch, setBookingSearch] = useState('');
  const [auditSearch, setAuditSearch] = useState('');

  // Commission rules form
  const [commPct, setCommPct] = useState('25');
  const [vatPct, setVatPct] = useState('0');
  const [thresholdAed, setThresholdAed] = useState('5000');
  const [basis, setBasis] = useState<'gross' | 'net'>('gross');
  const [requireApproval, setRequireApproval] = useState(true);

  // Invite form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<AdminRole>('operations');

  // Activity review modal
  const [reviewingActivity, setReviewingActivity] = useState<ActivityRecord | null>(null);
  const [reviewBundle, setReviewBundle] = useState<{
    options: ActivityOption[];
    media: ActivityMediaItem[];
    resources: InventoryResource[];
    revisions: ActivityRevision[];
  } | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewFeedback, setReviewFeedback] = useState('');
  const [healthStatus, setHealthStatus] = useState<HealthStatusPayload | null>(null);
  const [testingEmail, setTestingEmail] = useState(false);

  const loadHealth = useCallback(() => {
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data === 'object') {
          setHealthStatus(data as HealthStatusPayload);
        }
      })
      .catch(() => {
        setHealthStatus(null);
      });
  }, []);

  const load = useCallback(async () => {
    if (!adminRecord) return;
    setLoading(true);
    setError('');
    try {
      const data = await fetchAdminDashboardData();
      setSuppliers(data.suppliers);
      setActivities(data.activities);
      setBookings(data.bookings);
      setRefunds(data.refunds);
      setSettlements(data.settlements);
      setLedger(data.ledger);
      setNotifications(data.notifications);
      setAuditEvents(data.auditEvents);
      setInvites(data.invites);
      setAdmins(data.admins);
      setRule(data.commissionRule);
      if (data.commissionRule) {
        setCommPct(String(data.commissionRule.defaultCommissionBps / 100));
        setVatPct(String(data.commissionRule.vatBps / 100));
        setThresholdAed(String(data.commissionRule.settlementThresholdMinor / 100));
        setBasis(data.commissionRule.settlementBasis);
        setRequireApproval(data.commissionRule.requireActivityApproval);
      }
      loadHealth();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load admin data.');
    } finally {
      setLoading(false);
    }
  }, [adminRecord, loadHealth]);

  useEffect(() => {
    load();
  }, [load]);

  const kpis = useMemo(() => {
    const gross = bookings
      .filter((b) => b.status !== 'cancelled')
      .reduce((s, b) => s + b.grossMinor, 0);
    const comm = bookings
      .filter((b) => b.status !== 'cancelled')
      .reduce((s, b) => s + b.commissionMinor, 0);
    const pendingSuppliers = suppliers.filter((s) => s.status === 'pending').length;
    const pendingActivities = activities.filter(
      (a) => a.status === 'pending_review' || a.status === 'pending_approval',
    ).length;
    return { gross, comm, pendingSuppliers, pendingActivities };
  }, [bookings, suppliers, activities]);

  const filteredSuppliers = useMemo(() => {
    const q = supplierSearch.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter((s) =>
      `${s.businessName} ${s.contactName} ${s.emirate} ${s.tradeLicenseRef} ${s.status}`
        .toLowerCase()
        .includes(q),
    );
  }, [suppliers, supplierSearch]);

  const filteredActivities = useMemo(() => {
    const q = activitySearch.trim().toLowerCase();
    if (!q) return activities;
    return activities.filter((a) =>
      `${a.title} ${a.supplierName} ${a.destination} ${a.category} ${a.status}`
        .toLowerCase()
        .includes(q),
    );
  }, [activities, activitySearch]);

  const filteredBookings = useMemo(() => {
    const q = bookingSearch.trim().toLowerCase();
    if (!q) return bookings;
    return bookings.filter((b) =>
      `${b.bookingRef} ${b.activityTitle} ${b.supplierName} ${b.slotDateLabel} ${b.status}`
        .toLowerCase()
        .includes(q),
    );
  }, [bookings, bookingSearch]);

  const filteredAuditEvents = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditEvents;
    return auditEvents.filter((ev) =>
      `${ev.actorEmail} ${ev.action} ${ev.summary}`.toLowerCase().includes(q),
    );
  }, [auditEvents, auditSearch]);

  if (!user) {
    return (
      <div className="max-w-2xl mx-auto px-6 py-20 text-center">
        <div className="w-12 h-12 rounded-2xl bg-rtg-accent-soft text-rtg-accent flex items-center justify-center mx-auto mb-4">
          <Shield className="w-6 h-6" aria-hidden="true" />
        </div>
        <h1 className="font-display text-4xl font-semibold text-rtg-text mb-3">
          Invitation-Only Admin Portal
        </h1>
        <p className="text-sm text-rtg-text-secondary mb-6 leading-relaxed">
          Sign in with the bootstrapped owner account or an invited staff email address to access
          marketplace governance.
        </p>
        <Button variant="primary" onClick={() => openAuthModal('user')}>
          Sign in
        </Button>
      </div>
    );
  }

  if (!adminRecord && pendingInvite) {
    return (
      <div className="max-w-lg mx-auto px-6 py-16">
        <Card className="text-center p-8 space-y-4">
          <h1 className="font-display text-3xl font-semibold text-rtg-text">
            Admin Invitation Ready
          </h1>
          <p className="text-sm text-rtg-text-secondary">
            You have been invited as <strong>{humanizeStatus(pendingInvite.role)}</strong> for{' '}
            <span className="font-mono text-rtg-text">{pendingInvite.email}</span>.
          </p>
          <Button
            variant="primary"
            onClick={async () => {
              try {
                await acceptPendingInvite();
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Unable to accept invite.');
              }
            }}
          >
            Accept Invitation
          </Button>
          {error && <Alert tone="error">{error}</Alert>}
        </Card>
      </div>
    );
  }

  if (!adminRecord) {
    return (
      <div className="max-w-2xl mx-auto px-6 py-20 text-center">
        <div className="w-12 h-12 rounded-2xl bg-rtg-surface-subtle text-rtg-text-muted flex items-center justify-center mx-auto mb-4">
          <Shield className="w-6 h-6" aria-hidden="true" />
        </div>
        <h1 className="font-display text-4xl font-semibold text-rtg-text mb-3">Access Restricted</h1>
        <p className="text-sm text-rtg-text-secondary leading-relaxed">
          Signed in as <span className="font-mono text-rtg-text">{user.email}</span>. Admin portal
          access is strictly invitation-only. Google Sign-In never grants admin rights
          automatically.
        </p>
      </div>
    );
  }

  const role = adminRecord.role;
  const canManageSuppliers = role === 'super_admin' || role === 'supplier_manager';
  const canManageFinance = role === 'super_admin' || role === 'finance';
  const canManageOps = role === 'super_admin' || role === 'operations';
  const isSuper = role === 'super_admin';

  const tabs: { id: AdminTab; label: string; icon: typeof LayoutDashboard; show: boolean }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard, show: true },
    { id: 'suppliers', label: 'Suppliers', icon: Users, show: canManageSuppliers },
    { id: 'activities', label: 'Activities', icon: Activity, show: canManageSuppliers },
    {
      id: 'bookings',
      label: 'Bookings & Refunds',
      icon: ClipboardCheck,
      show: canManageOps || canManageFinance,
    },
    { id: 'finance', label: 'Ledger & Payouts', icon: Wallet, show: canManageFinance },
    { id: 'rules', label: 'Commission & VAT', icon: SlidersHorizontal, show: canManageFinance },
    { id: 'admins', label: 'Admins & Invites', icon: Shield, show: isSuper },
    { id: 'emails', label: 'Email Log', icon: Mail, show: true },
    { id: 'audit', label: 'Audit Log', icon: BookOpen, show: true },
  ];

  const handleSeed = async () => {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const msg = await seedSampleMarketplace();
      setNotice(msg);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Seeding failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSeedYoush = async () => {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const msg = await seedYoushWatersportsTestData({ asAdmin: true });
      setNotice(msg);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Yoush test seeding failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleExportBackup = () => {
    const exportedAt = new Date().toISOString();
    const snapshot = {
      exportedAt,
      project: 'rango-travel-guide',
      collections: {
        suppliers,
        activities,
        bookings,
        refunds,
        settlements,
        ledger,
        commissionRule: rule,
        admins,
        invites,
        notifications,
        auditEvents,
      },
    };
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `rango-firestore-backup-${exportedAt.slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setNotice(`Downloaded JSON backup snapshot (${exportedAt.slice(0, 19).replace('T', ' ')} UTC).`);
  };

  const handleExportBookingsCsv = () => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    downloadCsvFile(
      `rango-bookings-${dateStamp}.csv`,
      ['BookingRef', 'Activity', 'Supplier', 'Date', 'Time', 'Guests', 'Status', 'GrossAED', 'CommissionAED', 'NetAED'],
      bookings.map((b) => [
        b.bookingRef,
        b.activityTitle,
        b.supplierName,
        b.slotDateLabel,
        b.slotTimeLabel,
        b.participantCount,
        b.status,
        (b.grossMinor / 100).toFixed(2),
        (b.commissionMinor / 100).toFixed(2),
        (b.supplierNetMinor / 100).toFixed(2),
      ]),
    );
    setNotice('Exported bookings CSV.');
  };

  const handleExportLedgerCsv = () => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    downloadCsvFile(
      `rango-ledger-${dateStamp}.csv`,
      ['EntryID', 'Type', 'BookingRef', 'SupplierID', 'AmountAED', 'Note'],
      ledger.map((l) => [
        l.entryId,
        l.entryType,
        l.bookingRef || '',
        l.supplierId,
        (l.amountMinor / 100).toFixed(2),
        l.note,
      ]),
    );
    setNotice('Exported ledger CSV.');
  };

  const openActivityReview = async (a: ActivityRecord) => {
    setReviewingActivity(a);
    setReviewFeedback(a.lastReviewFeedback || '');
    setReviewLoading(true);
    setReviewBundle(null);
    try {
      const bundle = await fetchActivityBundle(a.activityId);
      setReviewBundle({
        options: bundle.options,
        media: bundle.media,
        resources: bundle.resources,
        revisions: bundle.revisions,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load activity details.');
    } finally {
      setReviewLoading(false);
    }
  };

  const handleReviewDecision = async (
    a: ActivityRecord,
    nextStatus: ActivityStatus,
    feedback: string,
  ) => {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await adminReviewActivity({ activity: a, nextStatus, feedback });
      setNotice(`Activity "${a.title}" updated to ${humanizeStatus(nextStatus)}.`);
      setReviewingActivity(null);
      setReviewBundle(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Activity review failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await adminSaveCommissionRule({
        defaultCommissionBps: Math.round(Number(commPct) * 100),
        vatBps: Math.round(Number(vatPct) * 100),
        settlementThresholdMinor: Math.round(Number(thresholdAed) * 100),
        settlementBasis: basis,
        requireActivityApproval: requireApproval,
      });
      setNotice('Commission and tax rules saved and recorded in the audit log.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save rules.');
    } finally {
      setLoading(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const cleanEmail = inviteEmail.trim().toLowerCase();
    if (admins.some((a) => a.email.toLowerCase() === cleanEmail)) {
      setError(`${cleanEmail} is already an active admin.`);
      return;
    }
    if (invites.some((i) => i.email.toLowerCase() === cleanEmail && i.status === 'pending')) {
      setError(`A pending invitation already exists for ${cleanEmail}.`);
      return;
    }
    setLoading(true);
    try {
      await adminCreateInvite(cleanEmail, inviteRole);
      setInviteEmail('');
      setNotice(
        `Invitation created for ${cleanEmail}. Ask them to sign in with this exact email to accept access.`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create invite.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendTestEmail = async () => {
    if (!user?.email) {
      setError('Your signed-in account has no email address.');
      return;
    }
    setError('');
    setNotice('');
    setTestingEmail(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/emails/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          to: user.email,
          subject: 'Rango Travel Guide — Live Resend Email Test',
          text: `Hello,\n\nThis is a live transactional email test from Rango Travel Guide (${window.location.origin}).\nIf you received this in your inbox, your Resend DNS verification and API key are working properly.`,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        delivered?: boolean;
        mode?: string;
        messageId?: string | null;
        error?: string;
        note?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Email delivery test failed.');
      } else if (data.delivered) {
        setNotice(
          `Test email sent via Resend to ${user.email}${data.messageId ? ` (ID: ${data.messageId})` : ''}.`,
        );
      } else {
        setError(
          data.note ||
            'Server still in sandbox email mode. Add EMAIL_PROVIDER=resend, EMAIL_FROM, and EMAIL_PROVIDER_API_KEY in AI Studio Secrets/Environment, then restart.',
        );
      }
      loadHealth();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send test email.');
    } finally {
      setTestingEmail(false);
    }
  };

  const readinessItems = [
    {
      label: 'Payment Gateway',
      ready: Boolean(healthStatus && healthStatus.paymentProvider && healthStatus.paymentProvider !== 'sandbox'),
      detail:
        healthStatus?.paymentProvider && healthStatus.paymentProvider !== 'sandbox'
          ? `Provider: ${healthStatus.paymentProvider}`
          : 'Sandbox simulator active (select UAE gateway + GCP billing for live charges)',
    },
    {
      label: 'Webhook Signature Secret',
      ready: Boolean(healthStatus?.webhookSecretConfigured),
      detail: healthStatus?.webhookSecretConfigured
        ? 'HMAC webhook secret active on /api/payments/webhook'
        : 'Add PAYMENT_WEBHOOK_SECRET in server env before enabling live payments',
    },
    {
      label: 'Transactional Email (Resend)',
      ready: healthStatus?.emailDelivery === 'resend_configured',
      detail:
        healthStatus?.emailDelivery === 'resend_configured'
          ? 'Resend live delivery enabled'
          : 'Sandbox log only (set EMAIL_PROVIDER=resend, EMAIL_FROM, EMAIL_PROVIDER_API_KEY)',
    },
    {
      label: 'Cloud Media Storage',
      ready: healthStatus?.mediaStorage === 'external_configured',
      detail:
        healthStatus?.mediaStorage === 'external_configured'
          ? 'External bucket configured'
          : 'Local disk (/uploads) active — set STORAGE_PROVIDER & bucket for multi-instance prod',
    },
    {
      label: 'Persistent QR HMAC Secret',
      ready: Boolean(healthStatus?.qrSecretConfigured),
      detail: healthStatus?.qrSecretConfigured
        ? 'QR_HMAC_SECRET configured cleanly'
        : 'Set QR_HMAC_SECRET in production env so QR signatures persist across restarts',
    },
    {
      label: 'Tax & Fee Inclusive Pricing',
      ready: true,
      detail:
        (rule?.vatBps ?? 0) > 0
          ? `All listed prices include taxes & fees (${formatBps(rule?.vatBps ?? 0)} UAE VAT extracted internally)`
          : 'All listed prices include taxes & fees (no extra checkout taxes or fees)',
    },
  ];

  return (
    <div className="min-h-[calc(100vh-4.5rem)] flex flex-col lg:flex-row bg-rtg-canvas">
      <aside className="lg:w-64 bg-rtg-sidebar text-white shrink-0 p-5 lg:p-6">
        <div className="mb-6 hidden lg:block">
          <p className="text-[11px] text-slate-400">Admin Console</p>
          <p className="font-display text-2xl font-semibold text-white mt-0.5">
            {humanizeStatus(role)}
          </p>
          <p className="font-mono text-[11px] text-slate-300 truncate mt-1">{user.email}</p>
        </div>

        <nav
          aria-label="Admin portal sections"
          className="flex lg:flex-col gap-1 overflow-x-auto rtg-scroll-x pb-1 lg:pb-0"
        >
          {tabs
            .filter((t) => t.show)
            .map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-[6px] text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-rtg-sidebar-active text-white'
                      : 'text-slate-300 hover:text-white hover:bg-rtg-sidebar-hover'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{t.label}</span>
                </button>
              );
            })}
        </nav>
      </aside>

      <main className="flex-1 p-6 lg:p-10 max-w-6xl w-full min-w-0">
        {error && (
          <Alert tone="error" className="mb-5" onDismiss={() => setError('')}>
            {error}
          </Alert>
        )}
        {notice && (
          <Alert tone="success" className="mb-5" onDismiss={() => setNotice('')}>
            {notice}
          </Alert>
        )}

        {tab === 'overview' && (
          <div className="space-y-8">
            <PageHeader
              title="Marketplace Governance"
              description="Sandbox payment & email log active · Live charges remain locked until gateway keys and GCP billing are approved."
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  {isSuper && (
                    <>
                      <Button
                        variant="accent"
                        size="sm"
                        disabled={loading}
                        onClick={handleSeed}
                        leftIcon={<Database className="w-3.5 h-3.5" />}
                      >
                        Seed Sample Catalog
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={loading}
                        onClick={handleSeedYoush}
                        leftIcon={<Database className="w-3.5 h-3.5" />}
                      >
                        Seed Yoush Test
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={handleExportBackup}
                        leftIcon={<Download className="w-3.5 h-3.5" />}
                      >
                        Export JSON Backup
                      </Button>
                    </>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={load}
                    loading={loading}
                    leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
                  >
                    Refresh
                  </Button>
                </div>
              }
            />

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-px bg-rtg-border border border-rtg-border rounded-[6px] overflow-hidden">
              <KpiCard label="Gross Sandbox Volume" value={formatAed(kpis.gross)} />
              <KpiCard
                label="Platform Commission"
                value={formatAed(kpis.comm)}
                tone="success"
              />
              <KpiCard
                label="Pending Suppliers"
                value={String(kpis.pendingSuppliers)}
                tone={kpis.pendingSuppliers > 0 ? 'warning' : 'default'}
              />
              <KpiCard
                label="Pending Activities"
                value={String(kpis.pendingActivities)}
                tone={kpis.pendingActivities > 0 ? 'warning' : 'default'}
              />
            </div>

            <div className="grid lg:grid-cols-12 gap-5">
              <Card className="lg:col-span-7">
                <CardHeader
                  title="Phase 3 Launch Readiness"
                  description="Live environment status reported directly by the backend server (/api/health)."
                />
                <ul className="divide-y divide-rtg-border text-xs">
                  {readinessItems.map((item) => (
                    <li key={item.label} className="py-3 flex items-start justify-between gap-4">
                      <div className="flex items-start gap-2.5 min-w-0">
                        {item.ready ? (
                          <CheckCircle2
                            className="w-4 h-4 text-rtg-success shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                        ) : (
                          <Clock3
                            className="w-4 h-4 text-rtg-warning shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                        )}
                        <div>
                          <p className="font-semibold text-rtg-text">{item.label}</p>
                          <p className="text-[11px] text-rtg-text-secondary mt-0.5">
                            {item.detail}
                          </p>
                        </div>
                      </div>
                      <StatusBadge status={item.ready ? 'approved' : 'pending'} />
                    </li>
                  ))}
                </ul>
              </Card>

              <Card className="lg:col-span-5 space-y-5">
                <CardHeader
                  title="Money & Domain Cutover"
                  description="Current ledger rules and crawl/SEO posture."
                />
                <div className="rounded-lg bg-rtg-surface-muted border border-rtg-border p-4 text-xs space-y-2">
                  <div className="flex justify-between">
                    <span className="text-rtg-text-secondary">Default commission</span>
                    <strong className="font-mono text-rtg-text tabular-nums">
                      {formatBps(rule?.defaultCommissionBps ?? 2500)}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-rtg-text-secondary">Pricing &amp; UAE VAT</span>
                    <strong className="font-mono text-rtg-text tabular-nums">
                      {(rule?.vatBps ?? 0) > 0
                        ? `${formatBps(rule?.vatBps ?? 0)} included`
                        : 'Taxes & fees included'}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-rtg-text-secondary">Settlement threshold</span>
                    <strong className="font-mono text-rtg-text tabular-nums">
                      {formatAed(rule?.settlementThresholdMinor ?? 500000)} (
                      {rule?.settlementBasis ?? 'gross'})
                    </strong>
                  </div>
                </div>
                <div className="text-xs text-rtg-text-secondary leading-relaxed space-y-1.5">
                  <p>
                    <strong className="text-rtg-text">Canonical base:</strong>{' '}
                    <span className="font-mono">{healthStatus?.appUrl || 'rangotravelguide.com'}</span>
                  </p>
                  <p>
                    SEO sitemap (<span className="font-mono">/sitemap.xml</span>), robots.txt,
                    JSON-LD, and consent banner active. Automated Firestore exports require GCP
                    Cloud Billing.
                  </p>
                </div>
              </Card>
            </div>
          </div>
        )}

        {tab === 'suppliers' && (
          <div className="space-y-6">
            <PageHeader
              title="Suppliers"
              description="Review business credentials and approve or suspend tour operator accounts."
              actions={
                <SearchInput
                  value={supplierSearch}
                  onChange={setSupplierSearch}
                  placeholder="Search supplier or license…"
                  className="sm:w-64"
                  ariaLabel="Search suppliers"
                />
              }
            />
            <Card padding="none" className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-rtg-border bg-rtg-surface-muted text-rtg-text-secondary">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Business</th>
                    <th className="py-3 px-4 font-semibold">Emirate</th>
                    <th className="py-3 px-4 font-semibold">License</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold text-right">Fee</th>
                    <th className="py-3 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rtg-border">
                  {filteredSuppliers.map((s) => (
                    <tr key={s.supplierId} className="hover:bg-rtg-surface-muted/60">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-rtg-text">{s.businessName}</div>
                        <div className="text-[11px] text-rtg-text-muted">{s.contactName}</div>
                      </td>
                      <td className="py-3 px-4 text-rtg-text-secondary">{s.emirate}</td>
                      <td className="py-3 px-4 font-mono text-rtg-text-secondary">
                        {s.tradeLicenseRef}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge status={s.status} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatBps(s.commissionBps)}
                      </td>
                      <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                        {s.status !== 'approved' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await adminUpdateSupplierStatus(
                                s,
                                'approved',
                                s.commissionBps,
                                'Approved by admin',
                              );
                              await load();
                            }}
                            className="text-rtg-success font-semibold hover:underline"
                          >
                            Approve
                          </button>
                        )}
                        {s.status !== 'suspended' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await adminUpdateSupplierStatus(
                                s,
                                'suspended',
                                s.commissionBps,
                                'Suspended by admin',
                              );
                              await load();
                            }}
                            className="text-rtg-danger font-semibold hover:underline"
                          >
                            Suspend
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredSuppliers.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-rtg-text-muted">
                        No matching suppliers found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </Card>
          </div>
        )}

        {tab === 'activities' && (
          <div className="space-y-6">
            <PageHeader
              title="Activities Moderation"
              description="Inspect full customer preview, options, media, and revision history before approving or requesting edits."
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  <SearchInput
                    value={activitySearch}
                    onChange={setActivitySearch}
                    placeholder="Search title or supplier…"
                    className="sm:w-60"
                    ariaLabel="Search activities"
                  />
                  {isSuper && (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={loading}
                      onClick={handleSeedYoush}
                      leftIcon={<Database className="w-3.5 h-3.5" />}
                    >
                      Seed Yoush Listings
                    </Button>
                  )}
                </div>
              }
            />
            <Card padding="none" className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-rtg-border bg-rtg-surface-muted text-rtg-text-secondary">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Title</th>
                    <th className="py-3 px-4 font-semibold">Supplier</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold text-right">Complete</th>
                    <th className="py-3 px-4 font-semibold text-right">Price</th>
                    <th className="py-3 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rtg-border">
                  {filteredActivities.map((a) => (
                    <tr key={a.activityId} className="hover:bg-rtg-surface-muted/60">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-rtg-text">{a.title}</div>
                        <div className="text-[11px] text-rtg-text-muted">
                          {a.destination} · {a.category}
                          {a.revisionNumber ? ` · Rev ${a.revisionNumber}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-rtg-text-secondary">{a.supplierName}</td>
                      <td className="py-3 px-4">
                        <StatusBadge status={a.status} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-rtg-text-muted">
                        {typeof a.completionPct === 'number' ? `${a.completionPct}%` : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                        {formatAed(a.basePriceMinor)}
                      </td>
                      <td className="py-3 px-4 text-right space-x-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openActivityReview(a)}
                          className="text-rtg-text font-semibold hover:text-rtg-accent inline-flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Preview &amp; Review
                        </button>
                        {a.status !== 'published' && a.status !== 'approved' && (
                          <button
                            type="button"
                            onClick={() =>
                              handleReviewDecision(a, 'published', 'Approved and published')
                            }
                            className="text-rtg-success font-semibold hover:underline"
                          >
                            Publish
                          </button>
                        )}
                        {(a.status === 'approved' || a.status === 'published') && (
                          <button
                            type="button"
                            onClick={() => handleReviewDecision(a, 'paused', 'Paused by admin')}
                            className="text-rtg-danger font-semibold hover:underline"
                          >
                            Pause
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredActivities.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-rtg-text-muted">
                        No matching activities found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </Card>
          </div>
        )}

        {tab === 'bookings' && (
          <div className="space-y-8">
            <PageHeader
              title="Bookings & Refunds"
              description="Track guest reservations and process cancellation refund statuses."
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  <SearchInput
                    value={bookingSearch}
                    onChange={setBookingSearch}
                    placeholder="Search ref or activity…"
                    className="sm:w-60"
                    ariaLabel="Search bookings"
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleExportBookingsCsv}
                    disabled={bookings.length === 0}
                    leftIcon={<Download className="w-3.5 h-3.5" />}
                  >
                    Export CSV
                  </Button>
                </div>
              }
            />

            <Card padding="none" className="overflow-x-auto">
              <div className="px-4 py-3 border-b border-rtg-border bg-rtg-surface-muted">
                <h2 className="text-xs font-semibold text-rtg-text">Refund Queue</h2>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-rtg-border text-rtg-text-secondary">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Booking</th>
                    <th className="py-2.5 px-4 font-semibold">Reason</th>
                    <th className="py-2.5 px-4 font-semibold">Status</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Amount</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rtg-border">
                  {refunds.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-rtg-text-muted">
                        No refund requests.
                      </td>
                    </tr>
                  ) : (
                    refunds.map((r) => (
                      <tr key={r.refundId}>
                        <td className="py-2.5 px-4 font-mono">{r.bookingRef}</td>
                        <td className="py-2.5 px-4 text-rtg-text-secondary">{r.reason}</td>
                        <td className="py-2.5 px-4">
                          <StatusBadge status={r.status} />
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                          {formatAed(r.amountMinor)}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          {canManageFinance && r.status !== 'refunded' && (
                            <button
                              type="button"
                              onClick={async () => {
                                await adminUpdateRefundStatus(r, 'refunded');
                                await load();
                              }}
                              className="text-rtg-success font-semibold hover:underline"
                            >
                              Mark refunded
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </Card>

            <Card padding="none" className="overflow-x-auto">
              <div className="px-4 py-3 border-b border-rtg-border bg-rtg-surface-muted">
                <h2 className="text-xs font-semibold text-rtg-text">All Bookings</h2>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-rtg-border text-rtg-text-secondary">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Ref</th>
                    <th className="py-2.5 px-4 font-semibold">Activity</th>
                    <th className="py-2.5 px-4 font-semibold">Slot</th>
                    <th className="py-2.5 px-4 font-semibold">Status</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Gross</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rtg-border">
                  {filteredBookings.map((b) => (
                    <tr key={b.bookingId}>
                      <td className="py-2.5 px-4 font-mono">{b.bookingRef}</td>
                      <td className="py-2.5 px-4 text-rtg-text">{b.activityTitle}</td>
                      <td className="py-2.5 px-4 font-mono text-rtg-text-secondary tabular-nums">
                        {b.slotDateLabel} · {b.slotTimeLabel}
                      </td>
                      <td className="py-2.5 px-4">
                        <StatusBadge status={b.status} />
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                        {formatAed(b.grossMinor)}
                      </td>
                    </tr>
                  ))}
                  {filteredBookings.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-rtg-text-muted">
                        No matching bookings found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </Card>
          </div>
        )}

        {tab === 'finance' && (
          <div className="space-y-8">
            <PageHeader
              title="Ledger & Settlement Approvals"
              description="Manual review for supplier payout requests and immutable minor-unit accounting."
              actions={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleExportLedgerCsv}
                  disabled={ledger.length === 0}
                  leftIcon={<Download className="w-3.5 h-3.5" />}
                >
                  Export Ledger CSV
                </Button>
              }
            />

            <Card padding="none" className="overflow-x-auto">
              <div className="px-4 py-3 border-b border-rtg-border bg-rtg-surface-muted">
                <h2 className="text-xs font-semibold text-rtg-text">
                  Settlement Requests (Manual Review — Zero Auto-Payouts)
                </h2>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-rtg-border text-rtg-text-secondary">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Supplier</th>
                    <th className="py-2.5 px-4 font-semibold">Status</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Gross</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Net</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rtg-border">
                  {settlements.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-rtg-text-muted">
                        No payout requests yet.
                      </td>
                    </tr>
                  ) : (
                    settlements.map((s) => (
                      <tr key={s.settlementId}>
                        <td className="py-2.5 px-4 font-medium text-rtg-text">
                          {s.supplierName}
                        </td>
                        <td className="py-2.5 px-4">
                          <StatusBadge status={s.status} />
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                          {formatAed(s.grossEligibleMinor)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                          {formatAed(s.netPayableMinor)}
                        </td>
                        <td className="py-2.5 px-4 text-right space-x-2">
                          {s.status === 'requested' && (
                            <button
                              type="button"
                              onClick={async () => {
                                await adminUpdateSettlementStatus(
                                  s,
                                  'approved',
                                  'Approved for manual transfer',
                                );
                                await load();
                              }}
                              className="text-rtg-success font-semibold hover:underline"
                            >
                              Approve
                            </button>
                          )}
                          {s.status === 'approved' && (
                            <button
                              type="button"
                              onClick={async () => {
                                await adminUpdateSettlementStatus(
                                  s,
                                  'paid',
                                  'Marked paid (sandbox)',
                                );
                                await load();
                              }}
                              className="text-rtg-success font-semibold hover:underline"
                            >
                              Mark Paid
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </Card>

            <Card padding="none" className="overflow-x-auto">
              <div className="px-4 py-3 border-b border-rtg-border bg-rtg-surface-muted">
                <h2 className="text-xs font-semibold text-rtg-text">Immutable Financial Ledger</h2>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-rtg-border text-rtg-text-secondary">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Type</th>
                    <th className="py-2.5 px-4 font-semibold">Booking</th>
                    <th className="py-2.5 px-4 font-semibold">Note</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rtg-border">
                  {ledger.map((l) => (
                    <tr key={l.entryId}>
                      <td className="py-2.5 px-4 font-medium text-rtg-text">
                        {humanizeStatus(l.entryType)}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-rtg-text-secondary">
                        {l.bookingRef || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-rtg-text-secondary">{l.note}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                        {formatAed(l.amountMinor)}
                      </td>
                    </tr>
                  ))}
                  {ledger.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-rtg-text-muted">
                        No ledger entries yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </Card>
          </div>
        )}

        {tab === 'rules' && (
          <div className="max-w-xl space-y-6">
            <PageHeader
              title="Commission & VAT Rules"
              description="Adjust platform commission, internal included VAT reporting (all taxes and fees are included in listed prices), and payout thresholds."
            />
            <Card>
              <form onSubmit={handleSaveRule} className="space-y-4">
                <Field label="Default commission (%)">
                  <Input
                    type="number"
                    step="0.25"
                    min="0"
                    max="50"
                    value={commPct}
                    onChange={(e) => setCommPct(e.target.value)}
                    className="font-mono"
                  />
                </Field>
                <Field
                  label="Included UAE VAT component (%)"
                  hint="All customer prices include taxes and fees. Set to 5% when live tax invoicing is active to extract the included VAT share internally without adding extra checkout charges."
                >
                  <Input
                    type="number"
                    step="0.5"
                    min="0"
                    max="20"
                    value={vatPct}
                    onChange={(e) => setVatPct(e.target.value)}
                    className="font-mono"
                  />
                </Field>
                <div className="grid grid-cols-2 gap-4">
                  <Field label="Settlement threshold (AED)">
                    <Input
                      type="number"
                      min="0"
                      value={thresholdAed}
                      onChange={(e) => setThresholdAed(e.target.value)}
                      className="font-mono"
                    />
                  </Field>
                  <Field label="Threshold basis">
                    <Select
                      value={basis}
                      onChange={(e) => setBasis(e.target.value as 'gross' | 'net')}
                    >
                      <option value="gross">Gross sales</option>
                      <option value="net">Net sales</option>
                    </Select>
                  </Field>
                </div>
                <label className="flex items-center gap-2 text-xs text-rtg-text pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requireApproval}
                    onChange={(e) => setRequireApproval(e.target.checked)}
                  />
                  Require admin approval before supplier activities go live
                </label>
                <Button type="submit" variant="primary" loading={loading}>
                  Save rules
                </Button>
              </form>
            </Card>
          </div>
        )}

        {tab === 'admins' && (
          <div className="space-y-8">
            <PageHeader
              title="Admins & Invitations"
              description="Issue role-scoped staff invitations; Google Sign-In never grants admin access automatically."
            />
            <Alert tone="info">
              <strong>How adding a new admin works:</strong> 1) Enter their exact Google or
              Email/Password address and select a role below. 2) Ask them to sign in on this app
              using that verified email—they will see a banner to accept the invitation in one click.
            </Alert>
            <Card>
              <form onSubmit={handleInvite} className="flex flex-col sm:flex-row gap-3">
                <Input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="staff@rangotravelguide.com"
                  className="flex-1"
                />
                <Select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as AdminRole)}
                  className="sm:w-48"
                >
                  <option value="operations">Operations</option>
                  <option value="finance">Finance</option>
                  <option value="supplier_manager">Supplier Manager</option>
                  <option value="super_admin">Super Admin</option>
                </Select>
                <Button type="submit" variant="primary" loading={loading}>
                  Send invite
                </Button>
              </form>
            </Card>

            <div className="grid md:grid-cols-2 gap-6">
              <Card padding="none">
                <div className="px-4 py-3 border-b border-rtg-border bg-rtg-surface-muted text-xs font-semibold text-rtg-text">
                  Active Admins ({admins.length})
                </div>
                <ul className="divide-y divide-rtg-border text-xs">
                  {admins.map((a) => {
                    const isSelf = a.uid === user.uid;
                    return (
                      <li
                        key={a.uid}
                        className="px-4 py-3 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="font-mono text-rtg-text truncate">{a.email}</p>
                          <p className="text-[11px] text-rtg-text-muted">
                            {a.displayName || 'Staff admin'}
                            {isSelf ? ' · You' : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {isSelf ? (
                            <span className="text-rtg-accent font-medium">
                              {humanizeStatus(a.role)}
                            </span>
                          ) : (
                            <>
                              <Select
                                aria-label={`Role for ${a.email}`}
                                value={a.role}
                                onChange={async (e) => {
                                  const nextRole = e.target.value as AdminRole;
                                  setError('');
                                  setNotice('');
                                  try {
                                    await adminUpdateAdminRole(a, nextRole);
                                    setNotice(`Updated ${a.email} to ${humanizeStatus(nextRole)}.`);
                                    await load();
                                  } catch (err) {
                                    setError(
                                      err instanceof Error
                                        ? err.message
                                        : 'Unable to update admin role.',
                                    );
                                  }
                                }}
                                className="!py-1 !px-2 text-[11px] w-36"
                              >
                                <option value="operations">Operations</option>
                                <option value="finance">Finance</option>
                                <option value="supplier_manager">Supplier Manager</option>
                                <option value="super_admin">Super Admin</option>
                              </Select>
                              <button
                                type="button"
                                onClick={async () => {
                                  setError('');
                                  setNotice('');
                                  try {
                                    await adminRemoveAdmin(a);
                                    setNotice(`Removed admin access for ${a.email}.`);
                                    await load();
                                  } catch (err) {
                                    setError(
                                      err instanceof Error
                                        ? err.message
                                        : 'Unable to remove admin.',
                                    );
                                  }
                                }}
                                className="text-rtg-danger font-semibold hover:underline"
                              >
                                Remove
                              </button>
                            </>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </Card>
              <Card padding="none">
                <div className="px-4 py-3 border-b border-rtg-border bg-rtg-surface-muted text-xs font-semibold text-rtg-text">
                  Invitations ({invites.length})
                </div>
                <ul className="divide-y divide-rtg-border text-xs">
                  {invites.map((inv) => (
                    <li key={inv.inviteId} className="px-4 py-3 flex justify-between items-center gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-rtg-text truncate">{inv.email}</p>
                        <p className="text-[11px] text-rtg-text-muted">
                          {humanizeStatus(inv.role)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <StatusBadge status={inv.status} />
                        {inv.status === 'pending' && (
                          <button
                            type="button"
                            onClick={async () => {
                              setError('');
                              setNotice('');
                              try {
                                await adminRevokeInvite(inv);
                                setNotice(`Revoked invite for ${inv.email}.`);
                                await load();
                              } catch (err) {
                                setError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Unable to revoke invite.',
                                );
                              }
                            }}
                            className="text-rtg-danger font-semibold hover:underline"
                          >
                            Revoke
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                  {invites.length === 0 && (
                    <li className="px-4 py-8 text-center text-rtg-text-muted">
                      No invites issued.
                    </li>
                  )}
                </ul>
              </Card>
            </div>
          </div>
        )}

        {tab === 'emails' && (
          <div className="space-y-6">
            <PageHeader
              title="Email Delivery & Resend Log"
              description={
                healthStatus?.emailDelivery === 'resend_configured'
                  ? 'Resend live transactional delivery is active on the backend server.'
                  : 'Test email log only — set EMAIL_PROVIDER=resend, EMAIL_FROM, and EMAIL_PROVIDER_API_KEY in AI Studio Secrets/Env to send live emails.'
              }
              actions={
                <Button
                  variant="primary"
                  size="sm"
                  loading={testingEmail}
                  onClick={handleSendTestEmail}
                  leftIcon={<Mail className="w-3.5 h-3.5" />}
                >
                  Send Test Email ({user.email})
                </Button>
              }
            />
            {healthStatus?.emailDelivery !== 'resend_configured' && (
              <Alert tone="warning">
                <p>
                  <strong>Waiting for server environment variables:</strong> The server currently
                  reports <span className="font-mono">sandbox_log_only</span>. Required settings:
                </p>
                <p className="font-mono text-[11px] mt-1.5">
                  EMAIL_PROVIDER={healthStatus?.emailProvider || 'sandbox'} (needs resend) ·
                  EMAIL_FROM={healthStatus?.emailFromConfigured ? 'set' : 'missing'} ·
                  EMAIL_PROVIDER_API_KEY={healthStatus?.emailKeyConfigured ? 'set' : 'missing'}
                </p>
              </Alert>
            )}
            {notifications.length === 0 ? (
              <Card>
                <EmptyState
                  icon={<Mail className="w-5 h-5" />}
                  title="No email logs yet"
                  description="Booking confirmations, supplier alerts, and invites appear here."
                />
              </Card>
            ) : (
              <div className="space-y-3">
                {notifications.map((n) => (
                  <Card
                    key={n.notificationId}
                    className="flex flex-col sm:flex-row justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-rtg-text">{n.subject}</span>
                        <span className="text-rtg-text-muted">{n.recipientMasked}</span>
                        <StatusBadge status={n.deliveryStatus} />
                      </div>
                      <p className="text-xs text-rtg-text-secondary leading-relaxed">
                        {n.bodyPreview}
                      </p>
                      <p className="text-[11px] font-mono text-rtg-text-muted tabular-nums">
                        Retries: {n.retryCount} · {formatTimestamp(n.createdAt)}
                      </p>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={async () => {
                        await adminRetryNotification(n);
                        await load();
                      }}
                      className="self-start shrink-0"
                    >
                      Retry log
                    </Button>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'audit' && (
          <div className="space-y-6">
            <PageHeader
              title="Immutable Audit Log"
              description="Chronological log of admin governance, approvals, rule edits, and invitations."
              actions={
                <SearchInput
                  value={auditSearch}
                  onChange={setAuditSearch}
                  placeholder="Search actor or summary…"
                  className="sm:w-64"
                  ariaLabel="Search audit log"
                />
              }
            />
            <Card padding="none" className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-rtg-border bg-rtg-surface-muted text-rtg-text-secondary">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">When</th>
                    <th className="py-2.5 px-4 font-semibold">Actor</th>
                    <th className="py-2.5 px-4 font-semibold">Action</th>
                    <th className="py-2.5 px-4 font-semibold">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rtg-border">
                  {filteredAuditEvents.map((ev) => (
                    <tr key={ev.eventId}>
                      <td className="py-2.5 px-4 font-mono text-rtg-text-muted whitespace-nowrap tabular-nums">
                        {formatTimestamp(ev.createdAt)}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-rtg-text">{ev.actorEmail}</td>
                      <td className="py-2.5 px-4 text-rtg-accent font-medium">
                        {humanizeStatus(ev.action)}
                      </td>
                      <td className="py-2.5 px-4 text-rtg-text-secondary">{ev.summary}</td>
                    </tr>
                  ))}
                  {filteredAuditEvents.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-rtg-text-muted">
                        No matching audit events.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </Card>
          </div>
        )}
      </main>

      <Modal
        open={Boolean(reviewingActivity)}
        onClose={() => {
          setReviewingActivity(null);
          setReviewBundle(null);
        }}
        title={reviewingActivity?.title || 'Activity review'}
        description="Admin Listing Review · Inspect configuration, options, media, and revision history."
        maxWidthClass="max-w-5xl"
      >
        {reviewingActivity && (
          <div className="space-y-6">
            {reviewLoading ? (
              <p className="text-xs text-rtg-text-secondary py-8 text-center">
                Loading options, media, and revisions…
              </p>
            ) : (
              <ActivityPreviewCard
                activity={reviewingActivity}
                options={reviewBundle?.options || []}
                media={reviewBundle?.media || []}
                resources={reviewBundle?.resources || []}
                showEarningsHint
              />
            )}

            <div className="rounded-lg bg-rtg-surface-muted border border-rtg-border p-5 space-y-4">
              <h3 className="text-xs font-semibold text-rtg-text">
                Review Decision &amp; Supplier Feedback
              </h3>
              <textarea
                rows={3}
                value={reviewFeedback}
                onChange={(e) => setReviewFeedback(e.target.value)}
                placeholder="Optional note or required changes (sent to supplier notification log and saved in revision history)…"
                className="w-full rounded-[6px] px-3 py-2 bg-rtg-surface border border-rtg-border text-xs focus:outline-none focus:border-rtg-accent"
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  disabled={loading}
                  onClick={() =>
                    handleReviewDecision(
                      reviewingActivity,
                      'published',
                      reviewFeedback || 'Approved & published',
                    )
                  }
                  className="bg-rtg-success hover:bg-[#14532d]"
                >
                  Approve &amp; Publish
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={loading}
                  onClick={() =>
                    handleReviewDecision(
                      reviewingActivity,
                      'changes_requested',
                      reviewFeedback || 'Please update missing details and resubmit.',
                    )
                  }
                >
                  Request Changes
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={loading}
                  onClick={() =>
                    handleReviewDecision(
                      reviewingActivity,
                      'paused',
                      reviewFeedback || 'Paused by admin',
                    )
                  }
                >
                  Pause
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  disabled={loading}
                  onClick={() =>
                    handleReviewDecision(
                      reviewingActivity,
                      'rejected',
                      reviewFeedback || 'Rejected by moderation',
                    )
                  }
                >
                  Reject
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={loading}
                  onClick={() =>
                    handleReviewDecision(reviewingActivity, 'archived', reviewFeedback || 'Archived')
                  }
                >
                  Archive
                </Button>
              </div>
            </div>

            {reviewBundle && reviewBundle.revisions.length > 0 && (
              <div className="rounded-lg border border-rtg-border bg-rtg-surface p-5 space-y-3">
                <h3 className="text-xs font-semibold text-rtg-text">Revision History</h3>
                <ul className="divide-y divide-rtg-border text-xs">
                  {reviewBundle.revisions.map((rev) => (
                    <li
                      key={rev.revisionId}
                      className="py-2.5 flex flex-wrap justify-between gap-2"
                    >
                      <div>
                        <span className="font-mono text-rtg-accent mr-2">
                          Rev {rev.revisionNumber}
                        </span>
                        <span className="font-semibold text-rtg-text">
                          {humanizeStatus(rev.action)}
                        </span>
                        <span className="text-rtg-text-secondary"> · {rev.snapshotSummary}</span>
                        {rev.feedback && (
                          <p className="text-[11px] text-rtg-warning mt-0.5">
                            Feedback: {rev.feedback}
                          </p>
                        )}
                      </div>
                      <span className="font-mono text-[11px] text-rtg-text-muted tabular-nums">
                        {rev.actorEmail} · {formatTimestamp(rev.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
