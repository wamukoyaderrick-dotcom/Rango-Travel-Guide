import { useCallback, useEffect, useMemo, useState } from 'react';
import { Calendar, QrCode, RefreshCw, Star, Ticket } from 'lucide-react';
import type { BookingRecord, TicketRecord } from '../types';
import { useAuth } from '../contexts/AuthContext';
import {
  cancelCustomerBooking,
  fetchCustomerBookings,
  lookupPublicTicket,
} from '../lib/marketplaceService';
import {
  fetchCustomerReviewedBookingIds,
  submitActivityReview,
} from '../lib/activityConfigService';
import {
  calculateRefundMinor,
  formatAed,
  humanizeStatus,
  policyLabel,
  policyShortLabel,
} from '../lib/format';
import { TicketModal } from './TicketModal';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Modal,
  SearchInput,
  Skeleton,
  StatusBadge,
} from './ui';

type BookingFilter = 'all' | 'confirmed' | 'checked_in' | 'cancelled';

export function MyBookingsView() {
  const { user, openAuthModal } = useAuth();
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [ticketToShow, setTicketToShow] = useState<TicketRecord | null>(null);
  const [cancellingId, setCancellingId] = useState('');
  const [cancelTarget, setCancelTarget] = useState<BookingRecord | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<BookingFilter>('all');

  const [reviewingBookingId, setReviewingBookingId] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewedBookingIds, setReviewedBookingIds] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    if (!user) {
      setBookings([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [rows, reviewedMap] = await Promise.all([
        fetchCustomerBookings(user.uid),
        fetchCustomerReviewedBookingIds(user.uid).catch(() => ({})),
      ]);
      setBookings(rows);
      setReviewedBookingIds(reviewedMap);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load your bookings.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  const filteredBookings = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return bookings.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (q) {
        const text = `${b.bookingRef} ${b.activityTitle} ${b.supplierName} ${b.slotDateLabel}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [bookings, searchTerm, statusFilter]);

  const handleOpenTicket = async (b: BookingRecord) => {
    setError('');
    try {
      const t = await lookupPublicTicket(b.ticketId);
      if (t) {
        setTicketToShow(t);
      } else {
        setError('Ticket record could not be located.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to open ticket.');
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    const target = cancelTarget;
    setError('');
    setNotice('');
    setCancellingId(target.bookingId);
    try {
      const refundMinor = await cancelCustomerBooking(
        target,
        'Cancelled by customer via My Bookings',
      );
      setNotice(
        `Booking ${target.bookingRef} cancelled. Eligible refund under ${policyShortLabel(target.cancellationPolicy)}: ${formatAed(refundMinor)}. Slot capacity has been released.`,
      );
      setCancelTarget(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not cancel booking.');
    } finally {
      setCancellingId('');
    }
  };

  const handleSubmitReview = async (b: BookingRecord) => {
    setError('');
    setNotice('');
    setSubmittingReview(true);
    try {
      await submitActivityReview({
        booking: b,
        rating: reviewRating,
        comment: reviewComment,
      });
      setReviewedBookingIds((prev) => ({ ...prev, [b.bookingId]: true }));
      setReviewingBookingId('');
      setReviewComment('');
      setReviewRating(5);
      setNotice(`Thank you — your review for ${b.activityTitle} has been published.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to submit review.');
    } finally {
      setSubmittingReview(false);
    }
  };

  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-20 text-center">
        <div className="w-12 h-12 rounded-2xl bg-rtg-accent-soft text-rtg-accent flex items-center justify-center mx-auto mb-4">
          <Ticket className="w-6 h-6" aria-hidden="true" />
        </div>
        <h1 className="font-display text-4xl font-semibold text-rtg-text mb-3">
          My Bookings &amp; Tickets
        </h1>
        <p className="text-sm text-rtg-text-secondary mb-6 max-w-md mx-auto">
          Sign in to view your reservation history, download QR tickets, or manage cancellations.
        </p>
        <Button variant="primary" onClick={() => openAuthModal('user')}>
          Sign in
        </Button>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-rtg-border pb-5 mb-6">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-rtg-text">
            My Bookings
          </h1>
          <p className="text-xs sm:text-sm text-rtg-text-secondary mt-1">
            View QR tickets, submit verified reviews, and review sandbox cancellation eligibility.
          </p>
        </div>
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

      {bookings.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-1.5 overflow-x-auto rtg-scroll-x">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'confirmed', label: 'Confirmed' },
                { id: 'checked_in', label: 'Checked in' },
                { id: 'cancelled', label: 'Cancelled' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  statusFilter === f.id
                    ? 'bg-rtg-primary text-white'
                    : 'bg-rtg-surface border border-rtg-border text-rtg-text-secondary hover:text-rtg-text'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <SearchInput
            value={searchTerm}
            onChange={setSearchTerm}
            placeholder="Search reference or experience…"
            className="sm:w-64"
            ariaLabel="Search bookings"
          />
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : bookings.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Calendar className="w-5 h-5" />}
            title="No bookings yet"
            description="Reserve a Dubai, Abu Dhabi, or Ras Al Khaimah experience to see your QR tickets here."
          />
        </Card>
      ) : filteredBookings.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Ticket className="w-5 h-5" />}
            title="No matching bookings"
            description="Try clearing your search or selecting a different booking status filter."
            action={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSearchTerm('');
                  setStatusFilter('all');
                }}
              >
                Reset filters
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {filteredBookings.map((b) => {
            const eligibleRefund = calculateRefundMinor(b.grossMinor, b.cancellationPolicy);
            const canReview =
              (b.status === 'confirmed' || b.status === 'checked_in') &&
              !reviewedBookingIds[b.bookingId];
            const isReviewOpen = reviewingBookingId === b.bookingId;

            return (
              <Card key={b.bookingId} className="space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-rtg-text">{b.bookingRef}</span>
                      <StatusBadge status={b.status} />
                      <span className="text-rtg-text-muted">{humanizeStatus(b.paymentStatus)}</span>
                    </div>
                    <h2 className="font-display text-2xl font-semibold text-rtg-text leading-snug">
                      {b.activityTitle}
                    </h2>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-rtg-text-secondary">
                      <span>{b.supplierName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {b.slotDateLabel} · {b.slotTimeLabel} ({b.timezone})
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{b.participantCount} guest(s)</span>
                    </div>
                    <p className="text-[11px] text-rtg-text-muted">
                      Policy: {policyShortLabel(b.cancellationPolicy)}
                      {b.status === 'cancelled' && b.refundMinor > 0
                        ? ` · Refund recorded: ${formatAed(b.refundMinor)}`
                        : ''}
                      {reviewedBookingIds[b.bookingId] ? ' · Review submitted' : ''}
                    </p>
                  </div>

                  <div className="flex flex-col md:items-end gap-3 shrink-0">
                    <div className="md:text-right">
                      <p className="font-mono text-lg font-bold text-rtg-text tabular-nums">
                        {formatAed(b.grossMinor)}
                      </p>
                      <p className="text-[11px] text-rtg-text-muted">All taxes &amp; fees included</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => handleOpenTicket(b)}
                        leftIcon={<QrCode className="w-3.5 h-3.5" />}
                      >
                        View Ticket
                      </Button>
                      {canReview && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            if (isReviewOpen) {
                              setReviewingBookingId('');
                            } else {
                              setReviewingBookingId(b.bookingId);
                              setReviewRating(5);
                              setReviewComment('');
                            }
                          }}
                          leftIcon={<Star className="w-3.5 h-3.5 text-rtg-accent" />}
                        >
                          {isReviewOpen ? 'Close review' : 'Leave Review'}
                        </Button>
                      )}
                      {b.status === 'confirmed' && (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={cancellingId === b.bookingId}
                          onClick={() => setCancelTarget(b)}
                          title={`Estimated refund: ${formatAed(eligibleRefund)}`}
                          className="text-rtg-danger hover:bg-rtg-danger-soft"
                        >
                          Cancel booking
                        </Button>
                      )}
                    </div>
                  </div>
                </div>

                {isReviewOpen && (
                  <div className="border-t border-rtg-border pt-4 space-y-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-rtg-text">Your rating:</span>
                      <div className="flex items-center gap-1" role="group" aria-label="Star rating">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            onClick={() => setReviewRating(star)}
                            aria-label={`${star} star${star === 1 ? '' : 's'}`}
                            className="p-0.5 hover:scale-110 transition-transform"
                          >
                            <Star
                              className={`w-4 h-4 ${
                                star <= reviewRating
                                  ? 'fill-rtg-accent text-rtg-accent'
                                  : 'text-rtg-border-strong'
                              }`}
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                    <textarea
                      rows={3}
                      maxLength={1500}
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder="Share how your experience went, from guide hospitality to timing…"
                      className="w-full rounded-[6px] border border-rtg-border bg-rtg-surface px-3 py-2 text-xs text-rtg-text focus:outline-none focus:border-rtg-accent"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setReviewingBookingId('')}
                      >
                        Cancel
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        loading={submittingReview}
                        disabled={reviewComment.trim().length < 2}
                        onClick={() => handleSubmitReview(b)}
                      >
                        Submit Review
                      </Button>
                    </div>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Cancel Booking Confirmation Modal */}
      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title="Cancel this booking?"
        description={cancelTarget ? `${cancelTarget.bookingRef} · ${cancelTarget.activityTitle}` : ''}
        maxWidthClass="max-w-md"
        footer={
          <div className="flex items-center justify-end gap-2.5 w-full">
            <Button
              variant="secondary"
              size="sm"
              disabled={Boolean(cancellingId)}
              onClick={() => setCancelTarget(null)}
            >
              Keep booking
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={Boolean(cancellingId)}
              onClick={handleConfirmCancel}
            >
              Confirm cancellation
            </Button>
          </div>
        }
      >
        {cancelTarget && (
          <div className="space-y-3 text-xs text-rtg-text-secondary">
            <p>
              Cancelling releases your reserved capacity immediately and submits a sandbox refund
              record under the listing policy:
            </p>
            <div className="rounded-xl bg-rtg-surface-muted border border-rtg-border p-3.5 space-y-1.5">
              <div className="flex justify-between">
                <span>Policy</span>
                <span className="font-medium text-rtg-text">
                  {policyLabel(cancelTarget.cancellationPolicy)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Original paid</span>
                <span className="font-mono tabular-nums">{formatAed(cancelTarget.grossMinor)}</span>
              </div>
              <div className="flex justify-between font-semibold text-rtg-text pt-1.5 border-t border-rtg-border">
                <span>Eligible refund</span>
                <span className="font-mono tabular-nums">
                  {formatAed(
                    calculateRefundMinor(cancelTarget.grossMinor, cancelTarget.cancellationPolicy),
                  )}
                </span>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {ticketToShow && <TicketModal ticket={ticketToShow} onClose={() => setTicketToShow(null)} />}
    </div>
  );
}
