import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Edit3,
  Eye,
  Send,
  Star,
} from 'lucide-react';
import type {
  ActivityMediaItem,
  ActivityOption,
  ActivityRecord,
  ActivityReview,
  ActivityRevision,
  AvailabilitySlot,
  BookingRecord,
  InventoryResource,
  SupplierRecord,
} from '../../types';
import {
  fetchActivityBundle,
  fetchSupplierResources,
  replyToActivityReview,
  saveActivityConfiguration,
} from '../../lib/activityConfigService';
import {
  createRecurringAvailabilitySlots,
  updateAvailabilitySlotStatus,
} from '../../lib/marketplaceService';
import {
  addDaysIsoDate,
  formatAed,
  formatBps,
  formatTimestamp,
  humanizeStatus,
  safeHttpUrl,
} from '../../lib/format';
import { ActivityPreviewCard } from './ActivityPreviewCard';
import { MediaGalleryPanel } from './MediaGalleryPanel';
import { OptionsPricingPanel } from './OptionsPricingPanel';
import { SharedInventoryPanel } from './SharedInventoryPanel';
import { Alert, Button, StatusBadge, Tabs } from '../ui';

type ManageTab =
  | 'overview'
  | 'description'
  | 'media'
  | 'location'
  | 'options'
  | 'availability'
  | 'inventory'
  | 'requirements'
  | 'cancellation'
  | 'bookings'
  | 'reviews'
  | 'performance';

const MANAGE_TABS: { id: ManageTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'description', label: 'Description' },
  { id: 'media', label: 'Media' },
  { id: 'location', label: 'Location' },
  { id: 'options', label: 'Options & Pricing' },
  { id: 'availability', label: 'Availability' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'requirements', label: 'Booking Requirements' },
  { id: 'cancellation', label: 'Cancellation Policy' },
  { id: 'bookings', label: 'Bookings' },
  { id: 'reviews', label: 'Reviews' },
  { id: 'performance', label: 'Performance' },
];

interface ActivityManagerViewProps {
  supplier: SupplierRecord;
  activity: ActivityRecord;
  slots: AvailabilitySlot[];
  bookings: BookingRecord[];
  onBack: () => void;
  onEditInWizard: (step?: number) => void;
  onRefreshParent: () => Promise<void>;
}

export function ActivityManagerView({
  supplier,
  activity: initialActivity,
  slots,
  bookings,
  onBack,
  onEditInWizard,
  onRefreshParent,
}: ActivityManagerViewProps) {
  const [activity, setActivity] = useState<ActivityRecord>(initialActivity);
  const [tab, setTab] = useState<ManageTab>('overview');
  const [options, setOptions] = useState<ActivityOption[]>([]);
  const [media, setMedia] = useState<ActivityMediaItem[]>([]);
  const [resources, setResources] = useState<InventoryResource[]>([]);
  const [revisions, setRevisions] = useState<ActivityRevision[]>([]);
  const [reviews, setReviews] = useState<ActivityReview[]>([]);
  const [showPreview, setShowPreview] = useState(false);

  // Quick availability generator inside Activity Manager
  const [slotDate, setSlotDate] = useState(() => addDaysIsoDate(1));
  const [slotTime, setSlotTime] = useState('09:00');
  const [slotCap, setSlotCap] = useState('14');
  const [slotDays, setSlotDays] = useState('5');

  // Review reply
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Quick inline section edits
  const [descDraft, setDescDraft] = useState(initialActivity.description || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const activitySlots = useMemo(
    () => slots.filter((s) => s.activityId === activity.activityId),
    [slots, activity.activityId],
  );
  const activityBookings = useMemo(
    () => bookings.filter((b) => b.activityId === activity.activityId),
    [bookings, activity.activityId],
  );

  const loadBundle = useCallback(async () => {
    try {
      const [bundle, supRes] = await Promise.all([
        fetchActivityBundle(activity.activityId),
        fetchSupplierResources(supplier.ownerUid),
      ]);
      setOptions(bundle.options);
      setMedia(bundle.media);
      setResources(supRes);
      setRevisions(bundle.revisions);
      setReviews(bundle.reviews);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load activity details.');
    }
  }, [activity.activityId, supplier.ownerUid]);

  useEffect(() => {
    loadBundle();
  }, [loadBundle]);

  const metrics = useMemo(() => {
    const total = activityBookings.length;
    const cancelled = activityBookings.filter((b) => b.status === 'cancelled').length;
    const active = activityBookings.filter((b) => b.status !== 'cancelled');
    const revenueMinor = active.reduce((s, b) => s + b.grossMinor, 0);
    const earningsMinor = active.reduce((s, b) => s + b.supplierNetMinor, 0);
    const commissionMinor = active.reduce((s, b) => s + b.commissionMinor, 0);
    const avgRating =
      reviews.length > 0
        ? (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1)
        : '—';
    const cancelRate = total > 0 ? `${Math.round((cancelled / total) * 100)}%` : '0%';
    const today = new Date().toISOString().slice(0, 10);
    const upcoming = active.filter((b) => b.slotDateLabel >= today).length;
    return {
      total,
      cancelled,
      revenueMinor,
      earningsMinor,
      commissionMinor,
      avgRating,
      cancelRate,
      upcoming,
    };
  }, [activityBookings, reviews]);

  const handleSubmitApproval = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const updated = await saveActivityConfiguration({
        supplier,
        activity,
        status: 'pending_approval',
        revisionAction: activity.status === 'changes_requested' ? 'resubmitted' : 'submitted',
        optionsCount: options.length,
        mediaCount: media.length,
        resourcesCount: resources.length,
      });
      setActivity(updated);
      setNotice('Activity submitted for Admin approval.');
      await loadBundle();
      await onRefreshParent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submit failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDescription = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const updated = await saveActivityConfiguration({
        supplier,
        activity: { ...activity, description: descDraft },
        revisionAction: 'draft_saved',
        revisionNote: 'Updated description from Activity Manager',
        optionsCount: options.length,
        mediaCount: media.length,
        resourcesCount: resources.length,
      });
      setActivity(updated);
      setNotice('Description saved.');
      await onRefreshParent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddRecurringSlots = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const added = await createRecurringAvailabilitySlots({
        activity,
        startDate: slotDate,
        daysCount: Math.max(1, Math.min(14, Number(slotDays) || 1)),
        timeLabel: slotTime,
        capacityTotal: Math.max(1, Math.min(500, Number(slotCap) || 14)),
        priceMinor: activity.basePriceMinor,
      });
      setNotice(`Added ${added} scheduled slot(s) starting ${slotDate} at ${slotTime} GST.`);
      await onRefreshParent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add slots.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-rtg-surface border border-rtg-border rounded-[6px] p-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs text-rtg-text-secondary hover:text-rtg-text mb-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Back to all activities
          </button>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-3xl text-rtg-text">{activity.title}</h1>
            <StatusBadge status={activity.status} />
          </div>
          <p className="text-xs text-rtg-text-muted mt-1">
            {activity.destination} · {activity.category} · {options.length} option(s) · Commission{' '}
            {formatBps(activity.commissionBps ?? supplier.commissionBps)} (admin-locked)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Eye className="w-3.5 h-3.5" aria-hidden="true" />}
            onClick={() => setShowPreview((p) => !p)}
          >
            {showPreview ? 'Hide Preview' : 'Customer Preview'}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Edit3 className="w-3.5 h-3.5" aria-hidden="true" />}
            onClick={() => onEditInWizard(1)}
          >
            Open 12-Step Wizard
          </Button>
          {(activity.status === 'draft' || activity.status === 'changes_requested') && (
            <Button
              size="sm"
              loading={busy}
              leftIcon={<Send className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={handleSubmitApproval}
            >
              Submit for Approval
            </Button>
          )}
        </div>
      </div>

      {activity.lastReviewFeedback && (
        <Alert tone="warning" title="Admin Review Feedback">
          {activity.lastReviewFeedback}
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

      {showPreview && (
        <ActivityPreviewCard
          activity={activity}
          options={options}
          media={media}
          resources={resources}
          showEarningsHint
          onClose={() => setShowPreview(false)}
        />
      )}

      {/* 12 Keyboard-Navigable Horizontal Management Tabs */}
      <div className="bg-rtg-surface border border-rtg-border rounded-[6px] px-2">
        <Tabs
          ariaLabel="Activity management sections"
          value={tab}
          onChange={setTab}
          items={MANAGE_TABS}
          className="border-b-0"
        />
      </div>

      {/* Tab Content */}
      <div className="space-y-5">
        {tab === 'overview' && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-px bg-[#e5dfd3] border border-[#e5dfd3]">
            <div className="bg-white p-5">
              <p className="text-xs text-[#555e6b]">Total Bookings</p>
              <p className="font-mono text-2xl font-semibold text-[#1e293b] mt-1 tabular-nums">{metrics.total}</p>
            </div>
            <div className="bg-white p-5">
              <p className="text-xs text-[#555e6b]">Gross Revenue</p>
              <p className="font-mono text-2xl font-semibold text-[#1e293b] mt-1 tabular-nums">{formatAed(metrics.revenueMinor)}</p>
            </div>
            <div className="bg-white p-5">
              <p className="text-xs text-[#555e6b]">Supplier Net Earnings</p>
              <p className="font-mono text-2xl font-semibold text-[#166534] mt-1 tabular-nums">{formatAed(metrics.earningsMinor)}</p>
            </div>
            <div className="bg-white p-5">
              <p className="text-xs text-[#555e6b]">Upcoming Departures</p>
              <p className="font-mono text-2xl font-semibold text-[#8b6d43] mt-1 tabular-nums">{metrics.upcoming}</p>
            </div>
          </div>
        )}

        {tab === 'overview' && revisions.length > 0 && (
          <div className="bg-white border border-[#e5dfd3]">
            <h2 className="px-4 py-3 text-xs font-semibold text-[#1e293b] border-b border-[#e5dfd3]">
              Revision &amp; Approval History
            </h2>
            <ul className="divide-y divide-[#e5dfd3] text-xs">
              {revisions.map((r) => (
                <li key={r.revisionId} className="px-4 py-3 flex flex-wrap justify-between gap-2">
                  <div>
                    <span className="font-mono text-[#8b6d43] mr-2">Rev #{r.revisionNumber}</span>
                    <span className="font-medium text-[#1e293b]">{humanizeStatus(r.action)}</span>
                    <span className="text-[#555e6b] ml-2">{r.snapshotSummary}</span>
                    {r.feedback && <p className="text-[11px] text-[#92400e] mt-0.5">{r.feedback}</p>}
                  </div>
                  <span className="font-mono text-[11px] text-[#555e6b]">{formatTimestamp(r.createdAt)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {tab === 'description' && (
          <div className="bg-white border border-[#e5dfd3] p-6 space-y-4">
            <label className="block text-xs font-semibold text-[#1e293b]">Activity Description</label>
            <textarea rows={6} value={descDraft} onChange={(e) => setDescDraft(e.target.value)} className="w-full px-3 py-2 border border-[#e5dfd3] text-sm" />
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={handleSaveDescription} className="px-4 py-2 bg-[#1e293b] text-white text-xs font-medium">
                Save Description
              </button>
              <button type="button" onClick={() => onEditInWizard(2)} className="px-4 py-2 border border-[#e5dfd3] text-xs text-[#1e293b]">
                Edit Highlights &amp; Inclusions in Wizard
              </button>
            </div>
          </div>
        )}

        {tab === 'media' && (
          <MediaGalleryPanel
            activity={activity}
            media={media}
            onChange={setMedia}
            onFeaturedUrlChange={(url) => setActivity((a) => ({ ...a, imageUrl: url }))}
          />
        )}

        {tab === 'location' && (
          <div className="bg-white border border-[#e5dfd3] p-6 space-y-3 text-xs">
            <p className="font-semibold text-[#1e293b]">{activity.meetingPoint}</p>
            <p className="text-[#555e6b]">{activity.location?.address || 'No street address configured.'}</p>
            {activity.location?.meetingInstructions && (
              <p className="text-[#1e293b]">{activity.location.meetingInstructions}</p>
            )}
            {activity.location?.lat != null && activity.location?.lng != null && (
              <div className="space-y-2 pt-2">
                <div className="aspect-[16/7] border border-[#e5dfd3] overflow-hidden">
                  <iframe
                    title="Activity map"
                    src={`https://www.openstreetmap.org/export/embed.html?bbox=${activity.location.lng - 0.02}%2C${activity.location.lat - 0.015}%2C${activity.location.lng + 0.02}%2C${activity.location.lat + 0.015}&layer=mapnik&marker=${activity.location.lat}%2C${activity.location.lng}`}
                    className="w-full h-full"
                  />
                </div>
                <a href={safeHttpUrl(activity.location.googleMapsUrl)} target="_blank" rel="noreferrer" className="text-[#8b6d43] underline">
                  Open in Google Maps
                </a>
              </div>
            )}
            <div className="pt-2">
              <button type="button" onClick={() => onEditInWizard(4)} className="px-4 py-2 border border-[#1e293b] text-xs font-medium text-[#1e293b]">
                Edit Location &amp; Coordinates
              </button>
            </div>
          </div>
        )}

        {tab === 'options' && (
          <OptionsPricingPanel
            activity={activity}
            options={options}
            resources={resources}
            unitLabel={activity.bookingRequirements?.unitLabel || 'unit'}
            onChange={setOptions}
          />
        )}

        {tab === 'availability' && (
          <div className="space-y-5">
            <form onSubmit={handleAddRecurringSlots} className="bg-white border border-[#e5dfd3] p-5 grid sm:grid-cols-5 gap-3 items-end">
              <div>
                <label className="block text-[11px] text-[#555e6b] mb-1">Start Date</label>
                <input type="date" value={slotDate} onChange={(e) => setSlotDate(e.target.value)} className="w-full px-2.5 py-2 border border-[#e5dfd3] font-mono text-xs" />
              </div>
              <div>
                <label className="block text-[11px] text-[#555e6b] mb-1">Time (GST)</label>
                <input type="time" value={slotTime} onChange={(e) => setSlotTime(e.target.value)} className="w-full px-2.5 py-2 border border-[#e5dfd3] font-mono text-xs" />
              </div>
              <div>
                <label className="block text-[11px] text-[#555e6b] mb-1">Capacity</label>
                <input type="number" min="1" value={slotCap} onChange={(e) => setSlotCap(e.target.value)} className="w-full px-2.5 py-2 border border-[#e5dfd3] font-mono text-xs" />
              </div>
              <div>
                <label className="block text-[11px] text-[#555e6b] mb-1">Repeat Days</label>
                <input type="number" min="1" max="14" value={slotDays} onChange={(e) => setSlotDays(e.target.value)} className="w-full px-2.5 py-2 border border-[#e5dfd3] font-mono text-xs" />
              </div>
              <button type="submit" disabled={busy} className="px-4 py-2 bg-[#1e293b] text-white text-xs font-medium">
                Add Slots
              </button>
            </form>

            <div className="bg-white border border-[#e5dfd3] overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#e5dfd3] text-[#555e6b]">
                  <tr>
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">Time (GST)</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Booked / Total</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e5dfd3]">
                  {activitySlots.map((s) => (
                    <tr key={s.slotId}>
                      <td className="py-2.5 px-4 font-mono">{s.dateLabel}</td>
                      <td className="py-2.5 px-4 font-mono">{s.timeLabel}</td>
                      <td className="py-2.5 px-4"><StatusBadge status={s.status} /></td>
                      <td className="py-2.5 px-4 text-right font-mono">{s.capacityBooked + s.capacityHeld} / {s.capacityTotal}</td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            await updateAvailabilitySlotStatus(s, s.status === 'active' ? 'closed' : 'active');
                            await onRefreshParent();
                          }}
                          className="text-xs underline text-[#1e293b]"
                        >
                          {s.status === 'active' ? 'Close' : 'Reopen'}
                        </button>
                      </td>
                    </tr>
                  ))}
                  {activitySlots.length === 0 && (
                    <tr><td colSpan={5} className="py-8 text-center text-[#555e6b]">No dated slots published yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'inventory' && (
          <SharedInventoryPanel
            supplier={supplier}
            resources={resources}
            options={options}
            onResourcesChange={setResources}
          />
        )}

        {tab === 'requirements' && (
          <div className="bg-white border border-[#e5dfd3] p-6 space-y-2 text-xs">
            <p><strong>Age range:</strong> {activity.bookingRequirements?.minAge ?? '—'} to {activity.bookingRequirements?.maxAge ?? 'Any'}</p>
            <p><strong>Participants / booking:</strong> {activity.bookingRequirements?.minParticipants ?? 1}–{activity.bookingRequirements?.maxParticipants ?? 10}</p>
            <p><strong>Max per {activity.bookingRequirements?.unitLabel || 'unit'}:</strong> {activity.bookingRequirements?.participantsPerUnit ?? 1}</p>
            <p><strong>Confirmation:</strong> {humanizeStatus(activity.bookingRequirements?.confirmationMethod || 'instant')}</p>
            <p><strong>ID Required:</strong> {activity.bookingRequirements?.idRequired ? 'Yes' : 'No'} · <strong>Waiver:</strong> {activity.bookingRequirements?.waiverRequired ? 'Yes' : 'No'}</p>
            <div className="pt-3">
              <button type="button" onClick={() => onEditInWizard(9)} className="px-4 py-2 border border-[#1e293b] text-xs font-medium text-[#1e293b]">
                Edit Requirements in Wizard
              </button>
            </div>
          </div>
        )}

        {tab === 'cancellation' && (
          <div className="bg-white border border-[#e5dfd3] p-6 space-y-2 text-xs">
            <p><strong>Policy:</strong> {humanizeStatus(activity.cancellationPolicy)}</p>
            <p><strong>Summary:</strong> {activity.cancellationConfig?.summary || '—'}</p>
            <p><strong>Weather Policy:</strong> {activity.cancellationConfig?.weatherPolicy || '—'}</p>
            <p><strong>Reschedule Allowed:</strong> {activity.cancellationConfig?.rescheduleAllowed ? `Yes (up to ${activity.cancellationConfig.rescheduleHoursBefore}h before)` : 'No'}</p>
            <div className="pt-3">
              <button type="button" onClick={() => onEditInWizard(10)} className="px-4 py-2 border border-[#1e293b] text-xs font-medium text-[#1e293b]">
                Edit Cancellation Policy
              </button>
            </div>
          </div>
        )}

        {tab === 'bookings' && (
          <div className="bg-white border border-[#e5dfd3] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#e5dfd3] text-[#555e6b]">
                <tr>
                  <th className="py-3 px-4">Ref</th>
                  <th className="py-3 px-4">Option</th>
                  <th className="py-3 px-4">Date &amp; Time</th>
                  <th className="py-3 px-4">Guests / Units</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Net Earnings</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e5dfd3]">
                {activityBookings.map((b) => (
                  <tr key={b.bookingId}>
                    <td className="py-3 px-4 font-mono">{b.bookingRef}</td>
                    <td className="py-3 px-4 text-[#1e293b]">{b.optionName || b.packageName || 'Standard'}</td>
                    <td className="py-3 px-4 font-mono">{b.slotDateLabel} · {b.slotTimeLabel}</td>
                    <td className="py-3 px-4 font-mono">{b.participantCount} pax / {b.unitsReserved ?? 1} unit</td>
                    <td className="py-3 px-4"><StatusBadge status={b.status} /></td>
                    <td className="py-3 px-4 text-right font-mono">{formatAed(b.supplierNetMinor)}</td>
                  </tr>
                ))}
                {activityBookings.length === 0 && (
                  <tr><td colSpan={6} className="py-8 text-center text-[#555e6b]">No bookings for this activity yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'reviews' && (
          <div className="space-y-3">
            {reviews.length === 0 ? (
              <div className="bg-white border border-[#e5dfd3] p-8 text-center text-xs text-[#555e6b]">
                No customer reviews yet for this activity.
              </div>
            ) : (
              reviews.map((rev) => (
                <div key={rev.reviewId} className="bg-white border border-[#e5dfd3] p-5 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#1e293b]">{rev.customerName}</span>
                    <span className="inline-flex items-center gap-1 font-mono text-[#8b6d43]">
                      <Star className="w-3.5 h-3.5 fill-current" />
                      {rev.rating}/5
                    </span>
                  </div>
                  <p className="text-[#1e293b]">{rev.comment}</p>
                  {rev.supplierReply ? (
                    <p className="bg-[#f7f5f0] p-2.5 border-l-2 border-[#8b6d43] text-[#555e6b]">
                      <strong>Your reply:</strong> {rev.supplierReply}
                    </p>
                  ) : (
                    <div className="flex gap-2 pt-1">
                      <input
                        value={replyDrafts[rev.reviewId] || ''}
                        onChange={(e) => setReplyDrafts((d) => ({ ...d, [rev.reviewId]: e.target.value }))}
                        placeholder="Write a supplier reply..."
                        className="flex-1 px-2.5 py-1.5 border border-[#e5dfd3] text-xs"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          if (!(replyDrafts[rev.reviewId] || '').trim()) return;
                          await replyToActivityReview(rev, replyDrafts[rev.reviewId]);
                          await loadBundle();
                        }}
                        className="px-3 py-1.5 bg-[#1e293b] text-white text-xs"
                      >
                        Reply
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'performance' && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-px bg-[#e5dfd3] border border-[#e5dfd3]">
            <div className="bg-white p-5">
              <p className="text-xs text-[#555e6b]">Total Bookings</p>
              <p className="font-mono text-2xl font-semibold text-[#1e293b] mt-1">{metrics.total}</p>
            </div>
            <div className="bg-white p-5">
              <p className="text-xs text-[#555e6b]">Gross Revenue</p>
              <p className="font-mono text-2xl font-semibold text-[#1e293b] mt-1">{formatAed(metrics.revenueMinor)}</p>
            </div>
            <div className="bg-white p-5">
              <p className="text-xs text-[#555e6b]">Supplier Earnings</p>
              <p className="font-mono text-2xl font-semibold text-[#166534] mt-1">{formatAed(metrics.earningsMinor)}</p>
            </div>
            <div className="bg-white p-5">
              <p className="text-xs text-[#555e6b]">Platform Commission</p>
              <p className="font-mono text-2xl font-semibold text-[#b45309] mt-1">{formatAed(metrics.commissionMinor)}</p>
            </div>
            <div className="bg-white p-5">
              <p className="text-xs text-[#555e6b]">Customer Rating</p>
              <p className="font-mono text-2xl font-semibold text-[#8b6d43] mt-1">{metrics.avgRating}</p>
            </div>
            <div className="bg-white p-5">
              <p className="text-xs text-[#555e6b]">Cancellation Rate</p>
              <p className="font-mono text-2xl font-semibold text-[#1e293b] mt-1">{metrics.cancelRate}</p>
            </div>
            <div className="bg-white p-5 sm:col-span-2">
              <p className="text-xs text-[#555e6b]">Upcoming Bookings</p>
              <p className="font-mono text-2xl font-semibold text-[#1e293b] mt-1">{metrics.upcoming}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
