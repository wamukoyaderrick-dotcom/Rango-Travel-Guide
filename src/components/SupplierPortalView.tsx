import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Boxes,
  Building2,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ClipboardList,
  Database,
  Edit3,
  LayoutDashboard,
  List,
  Mail,
  Plus,
  QrCode,
  RefreshCw,
  Settings2,
  Star,
  Wallet,
} from 'lucide-react';
import type {
  ActivityCategory,
  ActivityRecord,
  ActivityReview,
  AvailabilitySlot,
  BookingRecord,
  CancellationPolicy,
  Emirate,
  InventoryResource,
  LedgerEntry,
  NotificationRecord,
  SettlementRecord,
} from '../types';
import { useAuth } from '../contexts/AuthContext';
import { DEFAULT_SETTLEMENT_THRESHOLD_MINOR } from '../lib/firebase';
import {
  fetchSupplierResources,
  fetchSupplierReviews,
  replyToActivityReview,
  seedYoushWatersportsTestData,
  updateSupplierProfile,
} from '../lib/activityConfigService';
import {
  applyAsSupplier,
  createAvailabilitySlot,
  createRecurringAvailabilitySlots,
  createSupplierActivity,
  fetchSupplierPortalData,
  lookupPublicTicket,
  requestSupplierSettlement,
  supplierCheckInTicket,
  updateAvailabilitySlotStatus,
} from '../lib/marketplaceService';
import {
  addDaysIsoDate,
  formatAed,
  formatBps,
  formatTimestamp,
  humanizeStatus,
} from '../lib/format';
import { GENERATED_IMAGES } from '../lib/seedData';
import { ActivityManagerView } from './activity-config/ActivityManagerView';
import { ActivityWizard } from './activity-config/ActivityWizard';
import { SharedInventoryPanel } from './activity-config/SharedInventoryPanel';
import { AvailabilityCalendar } from './supplier/AvailabilityCalendar';
import {
  Alert,
  Button,
  Card,
  CardHeader,
  DataTable,
  EmptyState,
  Field,
  Input,
  KpiCard,
  PageHeader,
  SearchInput,
  Select,
  StatusBadge,
  Tabs,
  Textarea,
  type DataTableColumn,
} from './ui';

type Tab =
  | 'overview'
  | 'activities'
  | 'inventory'
  | 'slots'
  | 'bookings'
  | 'reviews'
  | 'finance'
  | 'alerts'
  | 'settings';

export function SupplierPortalView() {
  const { user, supplierRecord, refreshRoles, openAuthModal } = useAuth();
  const [tab, setTab] = useState<Tab>('overview');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [activities, setActivities] = useState<ActivityRecord[]>([]);
  const [resources, setResources] = useState<InventoryResource[]>([]);
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [reviews, setReviews] = useState<ActivityReview[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [settlements, setSettlements] = useState<SettlementRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);

  // Filters & view switches
  const [activitySearch, setActivitySearch] = useState('');
  const [activityStatusFilter, setActivityStatusFilter] = useState<string>('all');
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingStatusFilter, setBookingStatusFilter] = useState<string>('all');
  const [slotSearch, setSlotSearch] = useState('');
  const [slotViewMode, setSlotViewMode] = useState<'calendar' | 'table'>('calendar');

  // Activity Configuration Module overlays
  const [wizardState, setWizardState] = useState<{
    activity?: ActivityRecord | null;
    step?: number;
  } | null>(null);
  const [managingActivity, setManagingActivity] = useState<ActivityRecord | null>(null);
  const [showLegacyForm, setShowLegacyForm] = useState(false);

  // Onboarding application form
  const [businessName, setBusinessName] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [emirate, setEmirate] = useState<Emirate>('Dubai');
  const [tradeLicenseRef, setTradeLicenseRef] = useState('');
  const [description, setDescription] = useState('');

  // Business profile settings form (synced from supplierRecord)
  const [profBusinessName, setProfBusinessName] = useState('');
  const [profContactName, setProfContactName] = useState('');
  const [profContactEmail, setProfContactEmail] = useState('');
  const [profContactPhone, setProfContactPhone] = useState('');
  const [profEmirate, setProfEmirate] = useState<Emirate>('Dubai');
  const [profLicenseRef, setProfLicenseRef] = useState('');
  const [profDescription, setProfDescription] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Quick single-option activity form
  const [actTitle, setActTitle] = useState('');
  const [actSubtitle, setActSubtitle] = useState('');
  const [actDesc, setActDesc] = useState('');
  const [actDest, setActDest] = useState<Emirate>('Dubai');
  const [actCat, setActCat] = useState<ActivityCategory>('Desert');
  const [actDur, setActDur] = useState('3 hours');
  const [actMeeting, setActMeeting] = useState('');
  const [actPolicy, setActPolicy] = useState<CancellationPolicy>('flexible_24h');
  const [actPriceAed, setActPriceAed] = useState('350');
  const [actImage, setActImage] = useState(GENERATED_IMAGES.desertHero);
  const [actInitDate, setActInitDate] = useState(() => addDaysIsoDate(3));
  const [actInitTime, setActInitTime] = useState('16:00');
  const [actInitCap, setActInitCap] = useState('10');

  // New Slot form
  const [slotActivityId, setSlotActivityId] = useState('');
  const [slotDate, setSlotDate] = useState(() => addDaysIsoDate(3));
  const [slotTime, setSlotTime] = useState('16:00');
  const [slotCap, setSlotCap] = useState('10');
  const [slotPriceAed, setSlotPriceAed] = useState('');
  const [slotRepeatDays, setSlotRepeatDays] = useState('1');

  // Check-in lookup & review replies
  const [checkTicketId, setCheckTicketId] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyingId, setReplyingId] = useState('');

  useEffect(() => {
    setContactName(user?.displayName || '');
    setContactEmail(user?.email || '');
  }, [user]);

  useEffect(() => {
    if (!supplierRecord) return;
    setProfBusinessName(supplierRecord.businessName || '');
    setProfContactName(supplierRecord.contactName || '');
    setProfContactEmail(supplierRecord.contactEmail || '');
    setProfContactPhone(supplierRecord.contactPhone || '');
    setProfEmirate(supplierRecord.emirate || 'Dubai');
    setProfLicenseRef(supplierRecord.tradeLicenseRef || '');
    setProfDescription(supplierRecord.description || '');
  }, [supplierRecord]);

  const loadData = useCallback(async () => {
    if (!user || !supplierRecord) return;
    setLoading(true);
    setError('');
    try {
      const [data, resList, revList] = await Promise.all([
        fetchSupplierPortalData(user.uid),
        fetchSupplierResources(user.uid),
        fetchSupplierReviews(user.uid).catch(() => []),
      ]);
      setActivities(data.activities);
      setResources(resList);
      setSlots(data.slots);
      setBookings(data.bookings);
      setReviews(revList);
      setLedger(data.ledger);
      setSettlements(data.settlements);
      setNotifications(data.notifications);
      if (data.activities.length > 0 && !slotActivityId) {
        setSlotActivityId(data.activities[0].activityId);
      }
      if (managingActivity) {
        const refreshed = data.activities.find((a) => a.activityId === managingActivity.activityId);
        if (refreshed) setManagingActivity(refreshed);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load supplier data.');
    } finally {
      setLoading(false);
    }
  }, [user, supplierRecord, slotActivityId, managingActivity]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const metrics = useMemo(() => {
    const activeBookings = bookings.filter((b) => b.status !== 'cancelled');
    const grossEligibleMinor = activeBookings.reduce((sum, b) => sum + b.grossMinor, 0);
    const commissionMinor = activeBookings.reduce((sum, b) => sum + b.commissionMinor, 0);
    const refundsMinor = bookings.reduce((sum, b) => sum + b.refundMinor, 0);
    const netMinor = Math.max(0, grossEligibleMinor - commissionMinor - refundsMinor);
    const thresholdMet = grossEligibleMinor >= DEFAULT_SETTLEMENT_THRESHOLD_MINOR;
    const thresholdPct = Math.min(
      100,
      Math.round((grossEligibleMinor / DEFAULT_SETTLEMENT_THRESHOLD_MINOR) * 100),
    );
    const liveActivities = activities.filter(
      (a) => a.status === 'approved' || a.status === 'published',
    ).length;
    const pendingActivities = activities.filter(
      (a) => a.status === 'pending_review' || a.status === 'pending_approval',
    ).length;
    const changesRequested = activities.filter((a) => a.status === 'changes_requested').length;
    const avgRating =
      reviews.length > 0
        ? (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)
        : '—';
    const todayIso = new Date().toISOString().slice(0, 10);
    const upcomingSlots = slots.filter((s) => s.status === 'active' && s.dateLabel >= todayIso).length;

    return {
      activeCount: activeBookings.length,
      grossEligibleMinor,
      commissionMinor,
      refundsMinor,
      netMinor,
      thresholdMet,
      thresholdPct,
      liveActivities,
      pendingActivities,
      changesRequested,
      avgRating,
      upcomingSlots,
    };
  }, [bookings, activities, reviews, slots]);

  // Revenue breakdown by activity (real data only)
  const revenueByActivity = useMemo(() => {
    const map = new Map<string, { title: string; grossMinor: number; netMinor: number; bookings: number }>();
    for (const b of bookings) {
      if (b.status === 'cancelled') continue;
      const cur = map.get(b.activityId) || {
        title: b.activityTitle,
        grossMinor: 0,
        netMinor: 0,
        bookings: 0,
      };
      cur.grossMinor += b.grossMinor;
      cur.netMinor += b.supplierNetMinor;
      cur.bookings += 1;
      map.set(b.activityId, cur);
    }
    return [...map.values()].sort((a, b) => b.grossMinor - a.grossMinor);
  }, [bookings]);

  const filteredActivities = useMemo(() => {
    const q = activitySearch.trim().toLowerCase();
    return activities.filter((a) => {
      if (activityStatusFilter !== 'all') {
        if (activityStatusFilter === 'live' && a.status !== 'approved' && a.status !== 'published') {
          return false;
        } else if (
          activityStatusFilter === 'pending' &&
          a.status !== 'pending_review' &&
          a.status !== 'pending_approval'
        ) {
          return false;
        } else if (
          activityStatusFilter !== 'live' &&
          activityStatusFilter !== 'pending' &&
          a.status !== activityStatusFilter
        ) {
          return false;
        }
      }
      if (!q) return true;
      return `${a.title} ${a.destination} ${a.category} ${a.meetingPoint}`.toLowerCase().includes(q);
    });
  }, [activities, activitySearch, activityStatusFilter]);

  const filteredBookings = useMemo(() => {
    const q = bookingSearch.trim().toLowerCase();
    return bookings.filter((b) => {
      if (bookingStatusFilter !== 'all' && b.status !== bookingStatusFilter) return false;
      if (!q) return true;
      return `${b.bookingRef} ${b.activityTitle} ${b.leadName} ${b.slotDateLabel}`
        .toLowerCase()
        .includes(q);
    });
  }, [bookings, bookingSearch, bookingStatusFilter]);

  const filteredSlots = useMemo(() => {
    const q = slotSearch.trim().toLowerCase();
    return [...slots]
      .sort((a, b) => a.startUtc.localeCompare(b.startUtc))
      .filter((s) => {
        if (!q) return true;
        const actName = activities.find((a) => a.activityId === s.activityId)?.title || s.activityId;
        return `${actName} ${s.dateLabel} ${s.timeLabel} ${s.status}`.toLowerCase().includes(q);
      })
      .slice(0, 80);
  }, [slots, activities, slotSearch]);

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!user?.emailVerified) {
      setError('Please verify your email address before applying.');
      return;
    }
    setLoading(true);
    try {
      await applyAsSupplier({
        businessName,
        contactName,
        contactEmail,
        contactPhone,
        emirate,
        tradeLicenseRef,
        description,
      });
      setNotice('Supplier application submitted. Your status is Pending until approved by an admin.');
      await refreshRoles();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Application failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierRecord) return;
    setError('');
    setNotice('');
    if (profBusinessName.trim().length < 2) {
      setError('Business name must be at least 2 characters.');
      return;
    }
    setSavingProfile(true);
    try {
      await updateSupplierProfile(supplierRecord.supplierId, {
        businessName: profBusinessName,
        contactName: profContactName,
        contactEmail: profContactEmail,
        contactPhone: profContactPhone,
        emirate: profEmirate,
        tradeLicenseRef: profLicenseRef,
        description: profDescription,
      });
      await refreshRoles();
      setNotice('Business profile saved successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update business profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCreateActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierRecord) return;
    setError('');
    setNotice('');
    const priceMinor = Math.round(Number(actPriceAed) * 100);
    if (!Number.isFinite(priceMinor) || priceMinor <= 0) {
      setError('Enter a valid positive AED price.');
      return;
    }
    setLoading(true);
    try {
      const created = await createSupplierActivity(supplierRecord, {
        title: actTitle,
        subtitle: actSubtitle,
        description: actDesc,
        destination: actDest,
        category: actCat,
        durationLabel: actDur,
        meetingPoint: actMeeting,
        cancellationPolicy: actPolicy,
        basePriceMinor: priceMinor,
        imageUrl: actImage,
        inclusions: ['Licensed local guide', 'Booking confirmation & QR ticket'],
        initialSlot:
          actInitDate && actInitTime
            ? {
                dateLabel: actInitDate,
                timeLabel: actInitTime,
                capacityTotal: Math.max(1, Math.min(500, Number(actInitCap) || 10)),
              }
            : undefined,
      });
      setActTitle('');
      setActSubtitle('');
      setActDesc('');
      setActMeeting('');
      setSlotActivityId(created.activityId);
      setShowLegacyForm(false);
      setNotice(
        `Activity listed${actInitDate ? ` with initial slot on ${actInitDate} at ${actInitTime}` : ''}. It is submitted for admin review before appearing publicly.`,
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create activity.');
    } finally {
      setLoading(false);
    }
  };

  const handleAddSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    const act = activities.find((a) => a.activityId === slotActivityId);
    if (!act) {
      setError('Choose an activity first.');
      return;
    }
    const parsedPriceMinor = slotPriceAed.trim()
      ? Math.round(Number(slotPriceAed) * 100)
      : act.basePriceMinor;
    if (!Number.isFinite(parsedPriceMinor) || parsedPriceMinor <= 0) {
      setError('Enter a valid positive AED slot price.');
      return;
    }
    const cap = Math.max(1, Math.min(500, Number(slotCap) || 10));
    const days = Math.max(1, Math.min(14, Number(slotRepeatDays) || 1));

    setError('');
    setNotice('');
    setLoading(true);
    try {
      if (days > 1) {
        const added = await createRecurringAvailabilitySlots({
          activity: act,
          startDate: slotDate,
          daysCount: days,
          timeLabel: slotTime,
          capacityTotal: cap,
          priceMinor: parsedPriceMinor,
        });
        setNotice(`Added ${added} daily slot(s) starting ${slotDate} at ${slotTime} (Asia/Dubai).`);
      } else {
        await createAvailabilitySlot({
          activity: act,
          dateLabel: slotDate,
          timeLabel: slotTime,
          capacityTotal: cap,
          priceMinor: parsedPriceMinor,
        });
        setNotice(`Added timed slot ${slotDate} · ${slotTime} (Asia/Dubai).`);
      }
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add slot.');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleSlot = async (slot: AvailabilitySlot) => {
    const next = slot.status === 'active' ? 'closed' : 'active';
    setError('');
    setNotice('');
    try {
      await updateAvailabilitySlotStatus(slot, next);
      setNotice(`Slot ${slot.dateLabel} · ${slot.timeLabel} is now ${next}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update slot status.');
    }
  };

  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      let id = checkTicketId.trim();
      if (id.startsWith('{')) {
        const parsed = JSON.parse(id) as { t?: string };
        if (parsed.t) id = parsed.t;
      }
      const ticket = await lookupPublicTicket(id);
      if (!ticket) {
        setError('Ticket not found.');
        return;
      }
      if (ticket.supplierOwnerUid !== user?.uid) {
        setError('This ticket belongs to a different operator.');
        return;
      }
      if (ticket.status !== 'valid') {
        setError(`Ticket cannot be checked in (status: ${humanizeStatus(ticket.status)}).`);
        return;
      }
      await supplierCheckInTicket(ticket);
      setCheckTicketId('');
      setNotice(`Checked in ${ticket.bookingRef} (${ticket.participantCount} guest(s)).`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Check-in failed.');
    }
  };

  const handleReplyReview = async (review: ActivityReview) => {
    const draft = (replyDrafts[review.reviewId] || '').trim();
    if (draft.length < 2) return;
    setReplyingId(review.reviewId);
    setError('');
    setNotice('');
    try {
      await replyToActivityReview(review, draft);
      setNotice('Reply published to customer review.');
      setReplyDrafts((prev) => ({ ...prev, [review.reviewId]: '' }));
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save reply.');
    } finally {
      setReplyingId('');
    }
  };

  const handleSeedYoush = async () => {
    if (!supplierRecord) return;
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const msg = await seedYoushWatersportsTestData({
        ownerUid: user?.uid,
        targetSupplier: supplierRecord,
        asAdmin: false,
      });
      setNotice(msg);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to seed test listings.');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestSettlement = async () => {
    if (!supplierRecord) return;
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await requestSupplierSettlement({
        supplier: supplierRecord,
        grossEligibleMinor: metrics.grossEligibleMinor,
        commissionMinor: metrics.commissionMinor,
        refundsMinor: metrics.refundsMinor,
      });
      setNotice('Settlement request submitted for Finance review. No automatic payout is issued.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit settlement request.');
    } finally {
      setLoading(false);
    }
  };

  // Unauthenticated gate
  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-20 text-center">
        <p className="text-xs font-medium text-rtg-accent tracking-wide mb-2">Supplier Portal</p>
        <h1 className="font-display text-4xl sm:text-5xl text-rtg-text mb-3">
          Partner with Rango Travel Guide
        </h1>
        <p className="text-sm text-rtg-text-secondary mb-7 max-w-lg mx-auto leading-relaxed">
          Sign in or create an account to manage tours, shared fleet availability, bookings, guest
          reviews, and payouts. All new operator accounts require administrator approval.
        </p>
        <Button size="lg" onClick={() => openAuthModal('supplier')}>
          Sign in to Supplier Portal
        </Button>
      </div>
    );
  }

  // Onboarding application form
  if (!supplierRecord) {
    return (
      <div className="max-w-2xl mx-auto px-6 py-12 space-y-6">
        <PageHeader
          breadcrumb={['Supplier Portal', 'Onboarding']}
          title="Apply as a verified operator"
          description="Submit your business details and UAE trade license reference. Full portal tools unlock once an administrator approves your application."
        />

        {error && (
          <Alert tone="error" onDismiss={() => setError('')}>
            {error}
          </Alert>
        )}

        <Card padding="lg">
          <form onSubmit={handleApply} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Business name" htmlFor="onb-biz" required>
                <Input
                  id="onb-biz"
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="Desert Horizon Tours LLC"
                />
              </Field>
              <Field label="Primary emirate" htmlFor="onb-emirate" required>
                <Select
                  id="onb-emirate"
                  value={emirate}
                  onChange={(e) => setEmirate(e.target.value as Emirate)}
                >
                  <option value="Dubai">Dubai</option>
                  <option value="Abu Dhabi">Abu Dhabi</option>
                  <option value="Ras Al Khaimah">Ras Al Khaimah</option>
                  <option value="Sharjah">Sharjah</option>
                  <option value="Fujairah">Fujairah</option>
                </Select>
              </Field>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Contact name" htmlFor="onb-name" required>
                <Input
                  id="onb-name"
                  required
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                />
              </Field>
              <Field label="Contact email" htmlFor="onb-email" required>
                <Input
                  id="onb-email"
                  type="email"
                  required
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                />
              </Field>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Phone" htmlFor="onb-phone">
                <Input
                  id="onb-phone"
                  type="tel"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="+971 50 000 0000"
                />
              </Field>
              <Field label="Trade license reference" htmlFor="onb-lic" required>
                <Input
                  id="onb-lic"
                  required
                  mono
                  value={tradeLicenseRef}
                  onChange={(e) => setTradeLicenseRef(e.target.value)}
                  placeholder="DED-DXB-123456"
                />
              </Field>
            </div>

            <Field
              label="Experience overview"
              htmlFor="onb-desc"
              hint="Briefly describe the tours, watersports, or experiences you operate."
            >
              <Textarea
                id="onb-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Private desert safaris, guided jet ski tours, and evening dhow charters."
              />
            </Field>

            <Alert tone="info">
              Proposed default commission is 25%. Settlements unlock at AED 5,000.00 gross confirmed
              sales pending Finance review. All listed prices include taxes and fees.
            </Alert>

            <div className="pt-1">
              <Button type="submit" size="lg" loading={loading}>
                Submit Application
              </Button>
            </div>
          </form>
        </Card>
      </div>
    );
  }

  const navItems: { id: Tab; label: string; icon: typeof LayoutDashboard; count?: number }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'activities', label: 'Activities', icon: ClipboardList, count: activities.length || undefined },
    { id: 'inventory', label: 'Shared Inventory', icon: Boxes, count: resources.length || undefined },
    { id: 'slots', label: 'Availability', icon: CalendarPlus },
    { id: 'bookings', label: 'Bookings & QR', icon: QrCode, count: metrics.activeCount || undefined },
    { id: 'reviews', label: 'Reviews', icon: Star, count: reviews.length || undefined },
    { id: 'finance', label: 'Earnings & Payouts', icon: Wallet },
    { id: 'alerts', label: 'Notifications', icon: Mail, count: notifications.length || undefined },
    { id: 'settings', label: 'Business Settings', icon: Building2 },
  ];

  // Table column definitions
  const activityColumns: DataTableColumn<ActivityRecord>[] = [
    {
      key: 'title',
      header: 'Activity',
      render: (a) => (
        <div className="min-w-[180px]">
          <button
            type="button"
            onClick={() => setManagingActivity(a)}
            className="font-semibold text-rtg-text hover:text-rtg-accent text-left"
          >
            {a.title}
          </button>
          <p className="text-[11px] text-rtg-text-muted mt-0.5">
            {a.category} · {a.durationLabel}
            {a.lastReviewFeedback ? ' · Review feedback attached' : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'destination',
      header: 'Emirate',
      render: (a) => <span className="text-rtg-text-secondary whitespace-nowrap">{a.destination}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (a) => (
        <div className="space-y-0.5">
          <StatusBadge status={a.status} />
          {a.status !== 'approved' && a.status !== 'published' && (
            <p className="text-[10px] text-rtg-text-muted">Hidden from public search</p>
          )}
        </div>
      ),
    },
    {
      key: 'complete',
      header: 'Setup',
      align: 'right',
      render: (a) => (
        <span className="font-mono tabular-nums text-rtg-text-secondary">
          {typeof a.completionPct === 'number' ? `${a.completionPct}%` : '—'}
        </span>
      ),
    },
    {
      key: 'price',
      header: 'Base Price',
      align: 'right',
      render: (a) => (
        <span className="font-mono tabular-nums font-medium text-rtg-text whitespace-nowrap">
          {formatAed(a.basePriceMinor)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (a) => (
        <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Settings2 className="w-3.5 h-3.5" aria-hidden="true" />}
            onClick={() => setManagingActivity(a)}
          >
            Manage
          </Button>
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<Edit3 className="w-3.5 h-3.5" aria-hidden="true" />}
            onClick={() => setWizardState({ activity: a, step: 1 })}
          >
            Wizard
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSlotActivityId(a.activityId);
              setSlotPriceAed(String(a.basePriceMinor / 100));
              setTab('slots');
            }}
          >
            Slots
          </Button>
        </div>
      ),
    },
  ];

  const slotColumns: DataTableColumn<AvailabilitySlot>[] = [
    {
      key: 'activity',
      header: 'Activity',
      render: (s) => (
        <span className="text-rtg-text font-medium truncate max-w-[220px] block">
          {activities.find((a) => a.activityId === s.activityId)?.title || s.activityId}
        </span>
      ),
    },
    {
      key: 'date',
      header: 'Date',
      render: (s) => <span className="font-mono tabular-nums text-rtg-text">{s.dateLabel}</span>,
    },
    {
      key: 'time',
      header: 'Time (GST)',
      render: (s) => <span className="font-mono tabular-nums text-rtg-text-secondary">{s.timeLabel}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (s) => <StatusBadge status={s.status} />,
    },
    {
      key: 'capacity',
      header: 'Booked / Total',
      align: 'right',
      render: (s) => (
        <span className="font-mono tabular-nums text-rtg-text-secondary">
          {s.capacityBooked + s.capacityHeld} / {s.capacityTotal}
        </span>
      ),
    },
    {
      key: 'price',
      header: 'Price',
      align: 'right',
      render: (s) => (
        <span className="font-mono tabular-nums text-rtg-text whitespace-nowrap">
          {formatAed(s.priceMinor)}
        </span>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      align: 'right',
      render: (s) => (
        <Button variant="secondary" size="sm" onClick={() => handleToggleSlot(s)}>
          {s.status === 'active' ? 'Close' : 'Reopen'}
        </Button>
      ),
    },
  ];

  const bookingColumns: DataTableColumn<BookingRecord>[] = [
    {
      key: 'ref',
      header: 'Reference',
      render: (b) => <span className="font-mono font-medium text-rtg-text">{b.bookingRef}</span>,
    },
    {
      key: 'activity',
      header: 'Activity & Lead Guest',
      render: (b) => (
        <div className="min-w-[180px]">
          <p className="font-medium text-rtg-text">{b.activityTitle}</p>
          <p className="text-[11px] text-rtg-text-muted">{b.leadName}</p>
        </div>
      ),
    },
    {
      key: 'slot',
      header: 'Departure',
      render: (b) => (
        <span className="font-mono tabular-nums text-rtg-text-secondary whitespace-nowrap">
          {b.slotDateLabel} · {b.slotTimeLabel}
        </span>
      ),
    },
    {
      key: 'guests',
      header: 'Guests',
      align: 'right',
      render: (b) => <span className="font-mono tabular-nums">{b.participantCount}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (b) => <StatusBadge status={b.status} />,
    },
    {
      key: 'net',
      header: 'Your Earnings',
      align: 'right',
      render: (b) => (
        <span className="font-mono tabular-nums font-semibold text-rtg-success whitespace-nowrap">
          {formatAed(b.supplierNetMinor)}
        </span>
      ),
    },
  ];

  const settlementColumns: DataTableColumn<SettlementRecord>[] = [
    {
      key: 'id',
      header: 'Settlement ID',
      render: (s) => <span className="font-mono text-rtg-text">{s.settlementId}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (s) => <StatusBadge status={s.status} />,
    },
    {
      key: 'gross',
      header: 'Gross',
      align: 'right',
      render: (s) => <span className="font-mono tabular-nums">{formatAed(s.grossEligibleMinor)}</span>,
    },
    {
      key: 'comm',
      header: 'Commission',
      align: 'right',
      render: (s) => <span className="font-mono tabular-nums text-rtg-text-secondary">{formatAed(s.commissionMinor)}</span>,
    },
    {
      key: 'net',
      header: 'Net Payable',
      align: 'right',
      render: (s) => (
        <span className="font-mono tabular-nums font-semibold text-rtg-success">
          {formatAed(s.netPayableMinor)}
        </span>
      ),
    },
  ];

  const ledgerColumns: DataTableColumn<LedgerEntry>[] = [
    {
      key: 'type',
      header: 'Entry Type',
      render: (l) => <span className="font-medium text-rtg-text">{humanizeStatus(l.entryType)}</span>,
    },
    {
      key: 'note',
      header: 'Description',
      render: (l) => <span className="text-rtg-text-secondary">{l.note}</span>,
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      render: (l) => (
        <span className="font-mono tabular-nums font-medium text-rtg-text whitespace-nowrap">
          {formatAed(l.amountMinor)}
        </span>
      ),
    },
  ];

  return (
    <div className="min-h-[calc(100vh-4rem)] flex flex-col lg:flex-row bg-rtg-canvas">
      {/* Clean structured desktop sidebar / mobile horizontal nav */}
      <aside
        aria-label="Supplier portal navigation"
        className="lg:w-64 bg-rtg-sidebar text-white shrink-0 border-b lg:border-b-0 lg:border-r border-[#24344d]"
      >
        <div className="p-5 border-b border-white/10 hidden lg:block space-y-2">
          <p className="text-[11px] font-medium text-white/60">Supplier Portal</p>
          <p className="font-display text-2xl text-white leading-tight truncate">
            {supplierRecord.businessName}
          </p>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#e5dfd3]">
            <span>{humanizeStatus(supplierRecord.status)}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{formatBps(supplierRecord.commissionBps)} fee</span>
          </div>
        </div>

        <nav className="flex lg:flex-col gap-1 p-3 lg:p-3 overflow-x-auto rtg-scroll-x">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id && !wizardState && !managingActivity;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  setWizardState(null);
                  setManagingActivity(null);
                  setTab(item.id);
                }}
                className={`flex items-center justify-between gap-2.5 px-3 py-2 rounded-[6px] text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-rtg-sidebar-active text-white'
                    : 'text-white/75 hover:text-white hover:bg-rtg-sidebar-hover'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0 opacity-90" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                {typeof item.count === 'number' && (
                  <span className="font-mono tabular-nums text-[11px] text-white/60">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main workspace viewport */}
      <main className="flex-1 p-5 sm:p-6 lg:p-8 max-w-6xl w-full space-y-6 min-w-0">
        {supplierRecord.status !== 'approved' && (
          <Alert tone="warning" title={`Account status: ${humanizeStatus(supplierRecord.status)}`}>
            Pending, rejected, or suspended supplier accounts cannot publish activities or receive
            customer bookings until approved by an administrator.
          </Alert>
        )}

        {error && (
          <Alert tone="error" onDismiss={() => setError('')}>
            {error}
          </Alert>
        )}
        {notice && (
          <Alert tone="success" onDismiss={() => setNotice('')}>
            {notice}
          </Alert>
        )}

        {wizardState && (
          <ActivityWizard
            supplier={supplierRecord}
            existingActivity={wizardState.activity}
            initialStep={wizardState.step || 1}
            onExit={async (saved) => {
              setWizardState(null);
              await loadData();
              if (saved) {
                setManagingActivity(saved);
              }
            }}
          />
        )}

        {!wizardState && managingActivity && (
          <ActivityManagerView
            supplier={supplierRecord}
            activity={managingActivity}
            slots={slots.filter((s) => s.activityId === managingActivity.activityId)}
            bookings={bookings.filter((b) => b.activityId === managingActivity.activityId)}
            onBack={() => setManagingActivity(null)}
            onEditInWizard={(step) => {
              const target = managingActivity;
              setManagingActivity(null);
              setWizardState({ activity: target, step: step || 1 });
            }}
            onRefreshParent={loadData}
          />
        )}

        {/* OVERVIEW */}
        {!wizardState && !managingActivity && tab === 'overview' && (
          <div className="space-y-6">
            <PageHeader
              breadcrumb={['Supplier Portal', 'Overview']}
              title="Operator Overview"
              description={`${supplierRecord.emirate} · License ${supplierRecord.tradeLicenseRef} · Commission rate ${formatBps(supplierRecord.commissionBps)}`}
              badge={<StatusBadge status={supplierRecord.status} />}
              actions={
                <>
                  {supplierRecord.status === 'approved' && (
                    <>
                      <Button
                        leftIcon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
                        onClick={() => setWizardState({ activity: null, step: 1 })}
                      >
                        Add New Activity
                      </Button>
                      <Button
                        variant="secondary"
                        leftIcon={<CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />}
                        onClick={() => setTab('slots')}
                      >
                        Schedule Dates
                      </Button>
                      <Button
                        variant="accent"
                        loading={loading}
                        leftIcon={<Database className="w-3.5 h-3.5" aria-hidden="true" />}
                        onClick={handleSeedYoush}
                      >
                        Seed Test Listings
                      </Button>
                    </>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={loading}
                    leftIcon={<RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
                    onClick={loadData}
                  >
                    Refresh
                  </Button>
                </>
              }
            />

            {/* Single-elevation 4-column KPI strip */}
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-px bg-rtg-border border border-rtg-border rounded-[6px] overflow-hidden">
              <KpiCard
                label="Gross Eligible Sales"
                value={formatAed(metrics.grossEligibleMinor)}
                hint={
                  metrics.thresholdMet
                    ? 'AED 5,000.00 payout threshold met'
                    : `${metrics.thresholdPct}% toward AED 5,000.00 threshold`
                }
              />
              <KpiCard
                label={`Platform Fee (${formatBps(supplierRecord.commissionBps)})`}
                value={formatAed(metrics.commissionMinor)}
                hint="Managed by marketplace admin"
              />
              <KpiCard
                label="Estimated Net Payable"
                value={formatAed(metrics.netMinor)}
                tone="success"
                hint={
                  metrics.refundsMinor > 0
                    ? `After ${formatAed(metrics.refundsMinor)} refunds`
                    : 'No refunds deducted'
                }
              />
              <KpiCard
                label="Active Bookings"
                value={metrics.activeCount}
                hint={`${metrics.liveActivities} live listing(s) · Avg rating ${metrics.avgRating}`}
              />
            </div>

            {/* Payout threshold progress + quick operational status */}
            <div className="grid lg:grid-cols-3 gap-5">
              <Card className="lg:col-span-2">
                <CardHeader
                  title="Settlement Readiness"
                  description="Payout requests unlock at AED 5,000.00 gross confirmed bookings and require Finance review."
                  action={
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setTab('finance')}
                      rightIcon={<ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />}
                    >
                      View Earnings
                    </Button>
                  }
                />
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-rtg-text-secondary">Progress toward threshold</span>
                    <span className="font-mono tabular-nums font-semibold text-rtg-text">
                      {formatAed(metrics.grossEligibleMinor)} / AED 5,000.00 ({metrics.thresholdPct}%)
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-valuenow={metrics.thresholdPct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label="Settlement threshold progress"
                    className="h-2.5 w-full bg-rtg-surface-subtle rounded-full overflow-hidden"
                  >
                    <div
                      className={`h-full transition-all duration-300 ${
                        metrics.thresholdMet ? 'bg-rtg-success' : 'bg-rtg-accent'
                      }`}
                      style={{ width: `${metrics.thresholdPct}%` }}
                    />
                  </div>
                </div>
              </Card>

              <Card>
                <CardHeader title="Catalog Snapshot" description="Live operational status" />
                <dl className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <dt className="text-rtg-text-secondary">Published &amp; live</dt>
                    <dd className="font-mono tabular-nums font-semibold text-rtg-success">
                      {metrics.liveActivities}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-rtg-text-secondary">Pending approval</dt>
                    <dd className="font-mono tabular-nums font-semibold text-rtg-warning">
                      {metrics.pendingActivities}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-rtg-text-secondary">Changes requested</dt>
                    <dd className="font-mono tabular-nums font-semibold text-rtg-danger">
                      {metrics.changesRequested}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-rtg-text-secondary">Upcoming open slots</dt>
                    <dd className="font-mono tabular-nums font-semibold text-rtg-text">
                      {metrics.upcomingSlots}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-rtg-text-secondary">Shared resources</dt>
                    <dd className="font-mono tabular-nums font-semibold text-rtg-text">
                      {resources.length}
                    </dd>
                  </div>
                </dl>
              </Card>
            </div>

            {/* Progressive disclosure: Recent Bookings & Activities */}
            <div className="grid xl:grid-cols-2 gap-5">
              <DataTable
                caption="Recent bookings"
                rows={bookings.slice(0, 5)}
                rowKey={(b) => b.bookingId}
                loading={loading}
                toolbar={
                  <>
                    <h2 className="text-xs font-semibold text-rtg-text">Recent Bookings</h2>
                    <Button variant="ghost" size="sm" onClick={() => setTab('bookings')}>
                      View all
                    </Button>
                  </>
                }
                columns={[
                  {
                    key: 'ref',
                    header: 'Ref',
                    render: (b) => <span className="font-mono text-rtg-text">{b.bookingRef}</span>,
                  },
                  {
                    key: 'activity',
                    header: 'Activity',
                    render: (b) => (
                      <span className="text-rtg-text truncate max-w-[160px] block">
                        {b.activityTitle}
                      </span>
                    ),
                  },
                  {
                    key: 'status',
                    header: 'Status',
                    render: (b) => <StatusBadge status={b.status} />,
                  },
                  {
                    key: 'net',
                    header: 'Net',
                    align: 'right',
                    render: (b) => (
                      <span className="font-mono tabular-nums text-rtg-success">
                        {formatAed(b.supplierNetMinor)}
                      </span>
                    ),
                  },
                ]}
                emptyState={
                  <EmptyState
                    icon={<QrCode className="w-5 h-5" />}
                    title="No bookings yet"
                    description="Confirmed guest reservations and QR check-ins will appear here."
                  />
                }
              />

              <DataTable
                caption="Your activities"
                rows={activities.slice(0, 5)}
                rowKey={(a) => a.activityId}
                loading={loading}
                toolbar={
                  <>
                    <h2 className="text-xs font-semibold text-rtg-text">Your Activities</h2>
                    <Button variant="ghost" size="sm" onClick={() => setTab('activities')}>
                      Manage all
                    </Button>
                  </>
                }
                columns={[
                  {
                    key: 'title',
                    header: 'Title',
                    render: (a) => (
                      <button
                        type="button"
                        onClick={() => setManagingActivity(a)}
                        className="font-medium text-rtg-text hover:text-rtg-accent text-left truncate max-w-[180px] block"
                      >
                        {a.title}
                      </button>
                    ),
                  },
                  {
                    key: 'status',
                    header: 'Status',
                    render: (a) => <StatusBadge status={a.status} />,
                  },
                  {
                    key: 'price',
                    header: 'Price',
                    align: 'right',
                    render: (a) => (
                      <span className="font-mono tabular-nums">{formatAed(a.basePriceMinor)}</span>
                    ),
                  },
                ]}
                emptyState={
                  <EmptyState
                    icon={<ClipboardList className="w-5 h-5" />}
                    title="No activities listed"
                    description="Launch the 12-step wizard to create your first bookable experience."
                    action={
                      supplierRecord.status === 'approved' ? (
                        <Button
                          size="sm"
                          leftIcon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
                          onClick={() => setWizardState({ activity: null, step: 1 })}
                        >
                          Add New Activity
                        </Button>
                      ) : undefined
                    }
                  />
                }
              />
            </div>
          </div>
        )}

        {/* ACTIVITIES */}
        {!wizardState && !managingActivity && tab === 'activities' && (
          <div className="space-y-6">
            <PageHeader
              breadcrumb={['Supplier Portal', 'Activities']}
              title="Products & Activities"
              description="Configure multi-option tours, shared fleet inventory, schedules, and media with the 12-step wizard."
              actions={
                supplierRecord.status === 'approved' ? (
                  <>
                    <Button
                      leftIcon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
                      onClick={() => setWizardState({ activity: null, step: 1 })}
                    >
                      Add New Activity
                    </Button>
                    <Button
                      variant="secondary"
                      loading={loading}
                      leftIcon={<Database className="w-3.5 h-3.5" aria-hidden="true" />}
                      onClick={handleSeedYoush}
                    >
                      Load Yoush Test
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowLegacyForm((v) => !v)}
                    >
                      {showLegacyForm ? 'Hide Quick Form' : 'Quick Form'}
                    </Button>
                  </>
                ) : undefined
              }
            />

            {supplierRecord.status === 'approved' && showLegacyForm && (
              <Card>
                <CardHeader
                  title="Quick single-option activity form"
                  description="For simple one-tier tours. Use the 12-step wizard for multiple options, shared fleet pools, or photo galleries."
                />
                <form onSubmit={handleCreateActivity} className="space-y-4">
                  <div className="grid md:grid-cols-2 gap-4">
                    <Field label="Activity title" htmlFor="qf-title" required>
                      <Input
                        id="qf-title"
                        required
                        value={actTitle}
                        onChange={(e) => setActTitle(e.target.value)}
                        placeholder="Sunset Dhow Cruise"
                      />
                    </Field>
                    <Field label="Short subtitle" htmlFor="qf-sub">
                      <Input
                        id="qf-sub"
                        value={actSubtitle}
                        onChange={(e) => setActSubtitle(e.target.value)}
                        placeholder="Evening cruise along Dubai Marina"
                      />
                    </Field>
                    <Field label="Destination" htmlFor="qf-dest">
                      <Select
                        id="qf-dest"
                        value={actDest}
                        onChange={(e) => setActDest(e.target.value as Emirate)}
                      >
                        <option value="Dubai">Dubai</option>
                        <option value="Abu Dhabi">Abu Dhabi</option>
                        <option value="Ras Al Khaimah">Ras Al Khaimah</option>
                        <option value="Sharjah">Sharjah</option>
                        <option value="Fujairah">Fujairah</option>
                      </Select>
                    </Field>
                    <Field label="Category" htmlFor="qf-cat">
                      <Select
                        id="qf-cat"
                        value={actCat}
                        onChange={(e) => setActCat(e.target.value as ActivityCategory)}
                      >
                        <option value="Desert">Desert</option>
                        <option value="Architecture">Architecture</option>
                        <option value="Water">Water</option>
                        <option value="Culture">Culture</option>
                        <option value="Mountains">Mountains</option>
                        <option value="Private">Private</option>
                      </Select>
                    </Field>
                    <Field label="Duration" htmlFor="qf-dur" required>
                      <Input
                        id="qf-dur"
                        required
                        value={actDur}
                        onChange={(e) => setActDur(e.target.value)}
                        placeholder="3 hours"
                      />
                    </Field>
                    <Field
                      label="Price per guest (AED)"
                      htmlFor="qf-price"
                      hint="All taxes and fees must be included in this price."
                      required
                    >
                      <Input
                        id="qf-price"
                        required
                        type="number"
                        min="1"
                        mono
                        value={actPriceAed}
                        onChange={(e) => setActPriceAed(e.target.value)}
                      />
                    </Field>
                    <Field label="Meeting point" htmlFor="qf-meet" required>
                      <Input
                        id="qf-meet"
                        required
                        value={actMeeting}
                        onChange={(e) => setActMeeting(e.target.value)}
                        placeholder="Dubai Marina Pier 7"
                      />
                    </Field>
                    <Field label="Cancellation policy" htmlFor="qf-pol">
                      <Select
                        id="qf-pol"
                        value={actPolicy}
                        onChange={(e) => setActPolicy(e.target.value as CancellationPolicy)}
                      >
                        <option value="flexible_24h">Flexible · 24h free cancel</option>
                        <option value="moderate_48h">Moderate · 48h 50% refund</option>
                        <option value="non_refundable">Non-refundable</option>
                      </Select>
                    </Field>
                  </div>

                  <Field label="Cover image preset" htmlFor="qf-img">
                    <Select
                      id="qf-img"
                      value={actImage}
                      onChange={(e) => setActImage(e.target.value)}
                    >
                      <option value={GENERATED_IMAGES.desertHero}>Desert pavilion twilight</option>
                      <option value={GENERATED_IMAGES.dubaiSkyline}>Downtown Dubai skyline</option>
                      <option value={GENERATED_IMAGES.abuDhabiMosque}>Abu Dhabi Grand Mosque</option>
                      <option value={GENERATED_IMAGES.dhowCruise}>Arabian teak dhow cruise</option>
                      <option value={GENERATED_IMAGES.desertBalloon}>Sunrise hot air balloon</option>
                      <option value={GENERATED_IMAGES.rakMountains}>Jebel Jais mountains</option>
                    </Select>
                  </Field>

                  <Field label="Description" htmlFor="qf-desc">
                    <Textarea
                      id="qf-desc"
                      rows={2}
                      value={actDesc}
                      onChange={(e) => setActDesc(e.target.value)}
                      placeholder="Full activity description"
                    />
                  </Field>

                  <div className="border-t border-rtg-border pt-4 grid sm:grid-cols-3 gap-3">
                    <Field label="First date (optional)" htmlFor="qf-date">
                      <Input
                        id="qf-date"
                        type="date"
                        mono
                        value={actInitDate}
                        onChange={(e) => setActInitDate(e.target.value)}
                      />
                    </Field>
                    <Field label="Start time (GST)" htmlFor="qf-time">
                      <Input
                        id="qf-time"
                        type="time"
                        mono
                        value={actInitTime}
                        onChange={(e) => setActInitTime(e.target.value)}
                      />
                    </Field>
                    <Field label="Guest capacity" htmlFor="qf-cap">
                      <Input
                        id="qf-cap"
                        type="number"
                        min="1"
                        max="500"
                        mono
                        value={actInitCap}
                        onChange={(e) => setActInitCap(e.target.value)}
                      />
                    </Field>
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <Button variant="secondary" onClick={() => setShowLegacyForm(false)}>
                      Cancel
                    </Button>
                    <Button type="submit" loading={loading}>
                      List Activity &amp; Submit for Approval
                    </Button>
                  </div>
                </form>
              </Card>
            )}

            <DataTable
              caption="Supplier activities list"
              columns={activityColumns}
              rows={filteredActivities}
              rowKey={(a) => a.activityId}
              loading={loading}
              toolbar={
                <>
                  <SearchInput
                    value={activitySearch}
                    onChange={setActivitySearch}
                    placeholder="Filter by title, emirate, or category…"
                    ariaLabel="Filter activities"
                    className="w-full sm:w-72"
                  />
                  <div className="flex items-center gap-2">
                    <Select
                      aria-label="Filter activities by status"
                      value={activityStatusFilter}
                      onChange={(e) => setActivityStatusFilter(e.target.value)}
                      className="w-44"
                    >
                      <option value="all">All statuses</option>
                      <option value="live">Live / Published</option>
                      <option value="pending">Pending approval</option>
                      <option value="draft">Draft</option>
                      <option value="changes_requested">Changes requested</option>
                      <option value="paused">Paused</option>
                      <option value="rejected">Rejected</option>
                    </Select>
                    <span className="text-[11px] font-mono tabular-nums text-rtg-text-muted whitespace-nowrap">
                      {filteredActivities.length} of {activities.length}
                    </span>
                  </div>
                </>
              }
              emptyState={
                <EmptyState
                  icon={<ClipboardList className="w-5 h-5" />}
                  title={activities.length === 0 ? 'No activities created yet' : 'No matching activities'}
                  description={
                    activities.length === 0
                      ? 'Click Add New Activity to launch the 12-step configuration wizard.'
                      : 'Try clearing your search or status filter.'
                  }
                  action={
                    activities.length === 0 && supplierRecord.status === 'approved' ? (
                      <Button
                        size="sm"
                        leftIcon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
                        onClick={() => setWizardState({ activity: null, step: 1 })}
                      >
                        Add New Activity
                      </Button>
                    ) : undefined
                  }
                />
              }
            />
          </div>
        )}

        {/* SHARED INVENTORY */}
        {!wizardState && !managingActivity && tab === 'inventory' && (
          <div className="space-y-6">
            <PageHeader
              breadcrumb={['Supplier Portal', 'Shared Inventory']}
              title="Shared Fleet & Resource Inventory"
              description="Manage shared jet skis, boats, 4x4 vehicles, guides, and maintenance blocks across all activity options."
            />
            <SharedInventoryPanel
              supplier={supplierRecord}
              resources={resources}
              onResourcesChange={setResources}
            />
          </div>
        )}

        {/* AVAILABILITY & CALENDAR */}
        {!wizardState && !managingActivity && tab === 'slots' && (
          <div className="space-y-6">
            <PageHeader
              breadcrumb={['Supplier Portal', 'Availability']}
              title="Availability, Dates & Times"
              description="Schedule single or repeating daily departure slots in Gulf Standard Time (Asia/Dubai)."
              actions={
                <Tabs
                  variant="segmented"
                  ariaLabel="Availability view mode"
                  value={slotViewMode}
                  onChange={setSlotViewMode}
                  items={[
                    {
                      id: 'calendar',
                      label: 'Calendar',
                      icon: <CalendarDays className="w-3.5 h-3.5" aria-hidden="true" />,
                    },
                    {
                      id: 'table',
                      label: 'Table',
                      icon: <List className="w-3.5 h-3.5" aria-hidden="true" />,
                    },
                  ]}
                />
              }
            />

            {supplierRecord.status === 'approved' && activities.length > 0 ? (
              <Card>
                <CardHeader
                  title="Add Departure Slots"
                  description="Click any day on the calendar below or enter a start date directly."
                />
                <form onSubmit={handleAddSlot} className="space-y-4">
                  <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-3">
                    <Field label="Activity" htmlFor="sl-act" className="sm:col-span-2">
                      <Select
                        id="sl-act"
                        value={slotActivityId}
                        onChange={(e) => {
                          setSlotActivityId(e.target.value);
                          const match = activities.find((a) => a.activityId === e.target.value);
                          if (match) setSlotPriceAed(String(match.basePriceMinor / 100));
                        }}
                      >
                        {activities.map((a) => (
                          <option key={a.activityId} value={a.activityId}>
                            {a.title}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Start date" htmlFor="sl-date">
                      <Input
                        id="sl-date"
                        type="date"
                        required
                        mono
                        value={slotDate}
                        onChange={(e) => setSlotDate(e.target.value)}
                      />
                    </Field>
                    <Field label="Time (GST)" htmlFor="sl-time">
                      <Input
                        id="sl-time"
                        type="time"
                        required
                        mono
                        value={slotTime}
                        onChange={(e) => setSlotTime(e.target.value)}
                      />
                    </Field>
                    <Field label="Capacity" htmlFor="sl-cap">
                      <Input
                        id="sl-cap"
                        type="number"
                        min="1"
                        max="500"
                        mono
                        value={slotCap}
                        onChange={(e) => setSlotCap(e.target.value)}
                      />
                    </Field>
                    <Field label="Repeat (days)" htmlFor="sl-rep">
                      <Input
                        id="sl-rep"
                        type="number"
                        min="1"
                        max="14"
                        mono
                        value={slotRepeatDays}
                        onChange={(e) => setSlotRepeatDays(e.target.value)}
                      />
                    </Field>
                  </div>
                  <div className="flex flex-wrap items-end justify-between gap-3 pt-1">
                    <Field
                      label="Price override (AED, optional)"
                      htmlFor="sl-price"
                      className="w-56"
                    >
                      <Input
                        id="sl-price"
                        type="number"
                        min="1"
                        mono
                        value={slotPriceAed}
                        onChange={(e) => setSlotPriceAed(e.target.value)}
                        placeholder="Uses activity base price"
                      />
                    </Field>
                    <Button type="submit" loading={loading}>
                      {Number(slotRepeatDays) > 1
                        ? `Add ${Math.min(14, Number(slotRepeatDays))} Daily Slots`
                        : 'Add Date & Time Slot'}
                    </Button>
                  </div>
                </form>
              </Card>
            ) : supplierRecord.status === 'approved' ? (
              <Alert tone="info">
                List an activity first in the{' '}
                <button
                  type="button"
                  onClick={() => setTab('activities')}
                  className="underline font-semibold"
                >
                  Activities
                </button>{' '}
                tab before scheduling dates and times.
              </Alert>
            ) : null}

            {slotViewMode === 'calendar' && (
              <AvailabilityCalendar
                slots={slots}
                selectedDate={slotDate}
                onSelectDate={(iso) => setSlotDate(iso)}
              />
            )}

            <DataTable
              caption="Scheduled departure slots"
              columns={slotColumns}
              rows={filteredSlots}
              rowKey={(s) => s.slotId}
              loading={loading}
              toolbar={
                <>
                  <SearchInput
                    value={slotSearch}
                    onChange={setSlotSearch}
                    placeholder="Filter slots by activity, date, or time…"
                    ariaLabel="Filter departure slots"
                    className="w-full sm:w-72"
                  />
                  <span className="text-[11px] font-mono tabular-nums text-rtg-text-muted">
                    Showing {filteredSlots.length} of {slots.length} slot(s)
                  </span>
                </>
              }
              emptyState={
                <EmptyState
                  icon={<CalendarDays className="w-5 h-5" />}
                  title="No timed slots scheduled"
                  description="Use the form above to add single or recurring daily departures."
                />
              }
            />
          </div>
        )}

        {/* BOOKINGS & QR CHECK-IN */}
        {!wizardState && !managingActivity && tab === 'bookings' && (
          <div className="space-y-6">
            <PageHeader
              breadcrumb={['Supplier Portal', 'Bookings & QR']}
              title="Bookings & QR Check-In"
              description="Scan or paste a guest ticket ID to validate and check in departures."
            />

            <Card>
              <form onSubmit={handleCheckIn} className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
                <Field
                  label="Ticket ID or QR payload"
                  htmlFor="qr-input"
                  className="flex-1"
                >
                  <Input
                    id="qr-input"
                    mono
                    value={checkTicketId}
                    onChange={(e) => setCheckTicketId(e.target.value)}
                    placeholder="tkt_... or pasted QR JSON"
                  />
                </Field>
                <Button
                  type="submit"
                  leftIcon={<CheckCircle2 className="w-4 h-4" aria-hidden="true" />}
                >
                  Check In Guest
                </Button>
              </form>
            </Card>

            <DataTable
              caption="Supplier bookings"
              columns={bookingColumns}
              rows={filteredBookings}
              rowKey={(b) => b.bookingId}
              loading={loading}
              toolbar={
                <>
                  <SearchInput
                    value={bookingSearch}
                    onChange={setBookingSearch}
                    placeholder="Search reference, activity, or guest…"
                    ariaLabel="Search bookings"
                    className="w-full sm:w-72"
                  />
                  <Select
                    aria-label="Filter bookings by status"
                    value={bookingStatusFilter}
                    onChange={(e) => setBookingStatusFilter(e.target.value)}
                    className="w-44"
                  >
                    <option value="all">All statuses</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="checked_in">Checked in</option>
                    <option value="cancelled">Cancelled</option>
                  </Select>
                </>
              }
              emptyState={
                <EmptyState
                  icon={<QrCode className="w-5 h-5" />}
                  title="No bookings found"
                  description="Once travelers book your live experiences, reservations will appear here."
                />
              }
            />
          </div>
        )}

        {/* CUSTOMER REVIEWS */}
        {!wizardState && !managingActivity && tab === 'reviews' && (
          <div className="space-y-6">
            <PageHeader
              breadcrumb={['Supplier Portal', 'Reviews']}
              title="Customer Reviews"
              description={`Average rating: ${metrics.avgRating} across ${reviews.length} guest review(s).`}
            />

            {reviews.length === 0 ? (
              <Card>
                <EmptyState
                  icon={<Star className="w-5 h-5" />}
                  title="No guest reviews yet"
                  description="Verified travelers can submit 1–5 star reviews from My Bookings after confirming a tour."
                />
              </Card>
            ) : (
              <div className="space-y-4">
                {reviews.map((r) => {
                  const actTitle =
                    activities.find((a) => a.activityId === r.activityId)?.title || r.activityId;
                  return (
                    <Card key={r.reviewId}>
                      <div className="flex flex-wrap items-start justify-between gap-3 mb-2">
                        <div>
                          <p className="text-sm font-semibold text-rtg-text">{r.customerName}</p>
                          <p className="text-[11px] text-rtg-text-muted">
                            {actTitle} · {formatTimestamp(r.createdAt)}
                          </p>
                        </div>
                        <div className="flex items-center gap-0.5" aria-label={`${r.rating} out of 5 stars`}>
                          {[1, 2, 3, 4, 5].map((star) => (
                            <Star
                              key={star}
                              className={`w-3.5 h-3.5 ${
                                star <= r.rating
                                  ? 'fill-rtg-accent text-rtg-accent'
                                  : 'text-rtg-border-strong'
                              }`}
                              aria-hidden="true"
                            />
                          ))}
                        </div>
                      </div>
                      <p className="text-xs text-rtg-text-secondary leading-relaxed">{r.comment}</p>
                      {r.supplierReply ? (
                        <div className="mt-3 pt-3 border-t border-rtg-border">
                          <p className="text-[11px] font-semibold text-rtg-text mb-0.5">
                            Your reply
                          </p>
                          <p className="text-xs text-rtg-text-secondary">{r.supplierReply}</p>
                        </div>
                      ) : (
                        <div className="mt-3 pt-3 border-t border-rtg-border flex flex-col sm:flex-row gap-2">
                          <Input
                            aria-label={`Reply to ${r.customerName}`}
                            value={replyDrafts[r.reviewId] || ''}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({ ...prev, [r.reviewId]: e.target.value }))
                            }
                            placeholder="Write a public reply to this guest…"
                            className="flex-1"
                          />
                          <Button
                            size="sm"
                            loading={replyingId === r.reviewId}
                            disabled={(replyDrafts[r.reviewId] || '').trim().length < 2}
                            onClick={() => handleReplyReview(r)}
                          >
                            Post Reply
                          </Button>
                        </div>
                      )}
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* EARNINGS, COMMISSION REPORTS & PAYOUTS */}
        {!wizardState && !managingActivity && tab === 'finance' && (
          <div className="space-y-6">
            <PageHeader
              breadcrumb={['Supplier Portal', 'Earnings & Payouts']}
              title="Earnings, Reports & Payouts"
              description="Gross payout threshold: AED 5,000.00 · Finance review required · No automatic payout."
              actions={
                <Button
                  disabled={!metrics.thresholdMet}
                  loading={loading}
                  onClick={handleRequestSettlement}
                >
                  Request Settlement
                </Button>
              }
            />

            <div className="grid sm:grid-cols-3 gap-px bg-rtg-border border border-rtg-border rounded-[6px] overflow-hidden">
              <KpiCard label="Gross Sales" value={formatAed(metrics.grossEligibleMinor)} />
              <KpiCard
                label={`Commission (${formatBps(supplierRecord.commissionBps)})`}
                value={formatAed(metrics.commissionMinor)}
              />
              <KpiCard label="Net Payable" value={formatAed(metrics.netMinor)} tone="success" />
            </div>

            {revenueByActivity.length > 0 && (
              <Card>
                <CardHeader
                  title="Revenue by Activity"
                  description="Active confirmed bookings (gross sales and your net share)"
                />
                <div className="space-y-3">
                  {revenueByActivity.map((item) => {
                    const maxGross = revenueByActivity[0]?.grossMinor || 1;
                    const widthPct = Math.max(4, Math.round((item.grossMinor / maxGross) * 100));
                    return (
                      <div key={item.title} className="space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-rtg-text">
                            {item.title}{' '}
                            <span className="text-rtg-text-muted font-normal">
                              · {item.bookings} booking{item.bookings === 1 ? '' : 's'}
                            </span>
                          </span>
                          <span className="font-mono tabular-nums text-rtg-text">
                            {formatAed(item.grossMinor)}{' '}
                            <span className="text-rtg-success">
                              (Net {formatAed(item.netMinor)})
                            </span>
                          </span>
                        </div>
                        <div className="h-2 w-full bg-rtg-surface-subtle rounded-full overflow-hidden">
                          <div
                            className="h-full bg-rtg-primary rounded-full"
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>
            )}

            <DataTable
              caption="Settlement requests"
              columns={settlementColumns}
              rows={settlements}
              rowKey={(s) => s.settlementId}
              loading={loading}
              toolbar={<h2 className="text-xs font-semibold text-rtg-text">Settlement Requests</h2>}
              emptyState={
                <EmptyState
                  icon={<Wallet className="w-5 h-5" />}
                  title="No settlement requests yet"
                  description="Once confirmed gross sales reach AED 5,000.00, request a payout for Finance review."
                />
              }
            />

            <DataTable
              caption="Immutable ledger journal"
              columns={ledgerColumns}
              rows={ledger}
              rowKey={(l) => l.entryId}
              loading={loading}
              toolbar={<h2 className="text-xs font-semibold text-rtg-text">Immutable Ledger Journal</h2>}
              emptyState={
                <p className="text-center text-xs text-rtg-text-muted py-4">
                  No ledger entries recorded yet.
                </p>
              }
            />
          </div>
        )}

        {/* NOTIFICATIONS */}
        {!wizardState && !managingActivity && tab === 'alerts' && (
          <div className="space-y-6">
            <PageHeader
              breadcrumb={['Supplier Portal', 'Notifications']}
              title="Booking & Approval Notifications"
              description="System updates for bookings, cancellations, and activity review decisions."
            />
            {notifications.length === 0 ? (
              <Card>
                <EmptyState
                  icon={<Mail className="w-5 h-5" />}
                  title="No notifications yet"
                  description="Activity approvals, new bookings, and cancellation alerts will appear here."
                />
              </Card>
            ) : (
              <div className="space-y-3">
                {notifications.map((n) => (
                  <Card key={n.notificationId} padding="sm">
                    <div className="flex flex-wrap justify-between gap-2 text-xs mb-1">
                      <span className="font-semibold text-rtg-text">{n.subject}</span>
                      <span className="font-mono text-[11px] text-rtg-text-muted">
                        {formatTimestamp(n.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-rtg-text-secondary leading-relaxed">
                      {n.bodyPreview}
                    </p>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {/* BUSINESS PROFILE & SETTINGS */}
        {!wizardState && !managingActivity && tab === 'settings' && (
          <div className="space-y-6">
            <PageHeader
              breadcrumb={['Supplier Portal', 'Business Settings']}
              title="Business Profile & Settings"
              description="Keep your operator contact and license information accurate for guests and admin reviews."
              badge={<StatusBadge status={supplierRecord.status} />}
            />

            <div className="grid lg:grid-cols-3 gap-5">
              <Card className="lg:col-span-2">
                <CardHeader title="Operator Profile" description="Visible to Rango admins and booking records" />
                <form onSubmit={handleSaveProfile} className="space-y-4">
                  <div className="grid sm:grid-cols-2 gap-4">
                    <Field label="Business name" htmlFor="prof-biz" required>
                      <Input
                        id="prof-biz"
                        required
                        value={profBusinessName}
                        onChange={(e) => setProfBusinessName(e.target.value)}
                      />
                    </Field>
                    <Field label="Primary emirate" htmlFor="prof-emirate" required>
                      <Select
                        id="prof-emirate"
                        value={profEmirate}
                        onChange={(e) => setProfEmirate(e.target.value as Emirate)}
                      >
                        <option value="Dubai">Dubai</option>
                        <option value="Abu Dhabi">Abu Dhabi</option>
                        <option value="Ras Al Khaimah">Ras Al Khaimah</option>
                        <option value="Sharjah">Sharjah</option>
                        <option value="Fujairah">Fujairah</option>
                      </Select>
                    </Field>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <Field label="Contact name" htmlFor="prof-name" required>
                      <Input
                        id="prof-name"
                        required
                        value={profContactName}
                        onChange={(e) => setProfContactName(e.target.value)}
                      />
                    </Field>
                    <Field label="Contact email" htmlFor="prof-email" required>
                      <Input
                        id="prof-email"
                        type="email"
                        required
                        value={profContactEmail}
                        onChange={(e) => setProfContactEmail(e.target.value)}
                      />
                    </Field>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <Field label="Contact phone" htmlFor="prof-phone">
                      <Input
                        id="prof-phone"
                        type="tel"
                        value={profContactPhone}
                        onChange={(e) => setProfContactPhone(e.target.value)}
                      />
                    </Field>
                    <Field label="Trade license reference" htmlFor="prof-lic" required>
                      <Input
                        id="prof-lic"
                        required
                        mono
                        value={profLicenseRef}
                        onChange={(e) => setProfLicenseRef(e.target.value)}
                      />
                    </Field>
                  </div>
                  <Field label="Business overview" htmlFor="prof-desc">
                    <Textarea
                      id="prof-desc"
                      rows={3}
                      value={profDescription}
                      onChange={(e) => setProfDescription(e.target.value)}
                    />
                  </Field>
                  <div className="pt-1 flex justify-end">
                    <Button type="submit" loading={savingProfile}>
                      Save Business Profile
                    </Button>
                  </div>
                </form>
              </Card>

              <Card>
                <CardHeader
                  title="Commercial Terms"
                  description="Read-only terms controlled by platform administration"
                />
                <dl className="space-y-3 text-xs">
                  <div>
                    <dt className="text-rtg-text-muted">Commission rate</dt>
                    <dd className="font-mono text-base font-semibold text-rtg-text tabular-nums mt-0.5">
                      {formatBps(supplierRecord.commissionBps)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-rtg-text-muted">Settlement threshold</dt>
                    <dd className="font-mono text-base font-semibold text-rtg-text tabular-nums mt-0.5">
                      AED 5,000.00 gross
                    </dd>
                  </div>
                  <div>
                    <dt className="text-rtg-text-muted">Currency</dt>
                    <dd className="font-mono text-rtg-text mt-0.5">AED (UAE Dirham)</dd>
                  </div>
                  <div>
                    <dt className="text-rtg-text-muted">Supplier ID</dt>
                    <dd className="font-mono text-[11px] text-rtg-text-secondary break-all mt-0.5">
                      {supplierRecord.supplierId}
                    </dd>
                  </div>
                </dl>
              </Card>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
