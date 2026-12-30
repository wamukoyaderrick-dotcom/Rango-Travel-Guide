import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Globe,
  Heart,
  Images,
  Info,
  MapPin,
  QrCode,
  Search,
  Share2,
  ShieldCheck,
  Star,
  Users,
  X,
} from 'lucide-react';
import type {
  ActivityMediaItem,
  ActivityOption,
  ActivityRecord,
  ActivityReview,
  AvailabilitySlot,
  Emirate,
  InventoryHold,
  InventoryResource,
  TicketRecord,
} from '../types';
import { useAuth } from '../contexts/AuthContext';
import {
  checkSharedAvailabilityForDeparture,
  createSharedOptionBooking,
  fetchActivityPublicDetails,
} from '../lib/activityConfigService';
import {
  confirmSandboxBooking,
  createInventoryHold,
  fetchSlotsForActivity,
  releaseInventoryHold,
} from '../lib/marketplaceService';
import {
  addDaysIsoDate,
  formatAed,
  formatAedWhole,
  formatDurationMinutes,
  formatTimestamp,
  getVideoEmbedUrl,
  humanizeStatus,
  policyLabel,
  policyShortLabel,
  randomId,
  safeHttpUrl,
} from '../lib/format';
import {
  calculateAddonsTotalMinor,
  calculateOptionPriceBreakdown,
  calculateUnitsRequired,
  generateDepartureTimes,
  isOptionAvailableOnDate,
} from '../lib/inventoryEngine';
import { SafeImage } from './SafeImage';
import { TicketModal } from './TicketModal';
import { Button, Modal } from './ui';

const SAVED_STORAGE_KEY = 'rtg_saved_activities_v1';

interface ActivityDetailViewProps {
  activity: ActivityRecord;
  isCatalogPreview?: boolean;
  relatedActivities?: ActivityRecord[];
  onBack: () => void;
  onSelectActivity?: (activity: ActivityRecord) => void;
  onFilterDestination?: (dest: Emirate | 'All') => void;
  onBookingCompleted: () => void;
}

function readSavedIds(): string[] {
  try {
    const raw = localStorage.getItem(SAVED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function ActivityDetailView({
  activity,
  isCatalogPreview = false,
  relatedActivities = [],
  onBack,
  onSelectActivity,
  onFilterDestination,
  onBookingCompleted,
}: ActivityDetailViewProps) {
  const { user, openAuthModal } = useAuth();

  // Multi-option & rich media state
  const [options, setOptions] = useState<ActivityOption[]>([]);
  const [media, setMedia] = useState<ActivityMediaItem[]>([]);
  const [resources, setResources] = useState<InventoryResource[]>([]);
  const [reviews, setReviews] = useState<ActivityReview[]>([]);
  const [activeImageUrl, setActiveImageUrl] = useState(activity.imageUrl);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryIdx, setGalleryIdx] = useState(0);
  const [descExpanded, setDescExpanded] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  // Wishlist (synced with homepage localStorage key)
  const [savedIds, setSavedIds] = useState<string[]>(() => readSavedIds());

  // Reviews filter state
  const [reviewSearch, setReviewSearch] = useState('');
  const [reviewSort, setReviewSort] = useState<'recent' | 'highest' | 'lowest'>('recent');

  // Booking selection state
  const [selectedOptionId, setSelectedOptionId] = useState('');
  const [selectedDate, setSelectedDate] = useState(() => addDaysIsoDate(2));
  const [selectedTime, setSelectedTime] = useState('');
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const [sharedCheck, setSharedCheck] = useState<{
    available: boolean;
    unitsRequired: number;
    maxParticipantsAvailable: number;
    windowLabel: string;
    perResource: { resourceId: string; name: string; total: number; used: number; available: number }[];
  } | null>(null);
  const [checkingAvail, setCheckingAvail] = useState(false);

  // Legacy slot-based state (fallback when activity has no activityOptions)
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(true);
  const [selectedSlotId, setSelectedSlotId] = useState('');
  const [selectedPackageIdx, setSelectedPackageIdx] = useState(0);
  const [quantity, setQuantity] = useState(2);
  const [activeHold, setActiveHold] = useState<InventoryHold | null>(null);
  const [holdSecondsLeft, setHoldSecondsLeft] = useState(0);

  const [step, setStep] = useState<'select' | 'checkout' | 'done'>('select');
  const [leadName, setLeadName] = useState('');
  const [leadEmail, setLeadEmail] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => randomId('idem', 10));

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [issuedTicket, setIssuedTicket] = useState<{
    ticket: TicketRecord;
    qrSignature: string;
  } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(savedIds));
    } catch {
      // Ignore storage quota errors in restricted browsers.
    }
  }, [savedIds]);

  const toggleSaved = (id: string) => {
    setSavedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const isSaved = savedIds.includes(activity.activityId);

  useEffect(() => {
    setLeadName(user?.displayName || '');
    setLeadEmail(user?.email || '');
  }, [user]);

  // Reset per-activity transient UI state whenever activity changes directly
  useEffect(() => {
    setActiveImageUrl(activity.imageUrl);
    setSelectedOptionId('');
    setSelectedTime('');
    setSelectedAddonIds([]);
    setSelectedSlotId('');
    setSelectedPackageIdx(0);
    setStep('select');
    setError('');
    setDescExpanded(false);
    setReviewSearch('');
    setGalleryOpen(false);
  }, [activity.activityId, activity.imageUrl]);

  useEffect(() => {
    let active = true;
    setLoadingSlots(true);
    if (isCatalogPreview) {
      setSlots([]);
      setOptions([]);
      setMedia([]);
      setResources([]);
      setReviews([]);
      setLoadingSlots(false);
      return;
    }
    Promise.all([
      fetchActivityPublicDetails(activity.activityId),
      fetchSlotsForActivity(activity.activityId),
    ])
      .then(([details, rows]) => {
        if (!active) return;
        const activeOpts = details.options.filter((o) => o.status === 'active');
        setOptions(activeOpts);
        setMedia(details.media);
        setResources(details.resources);
        setReviews(details.reviews);
        const featuredImg =
          details.media.find((m) => m.type === 'image' && m.isFeatured)?.url ||
          details.media.find((m) => m.type === 'image')?.url ||
          activity.imageUrl;
        setActiveImageUrl(featuredImg);
        if (activeOpts.length > 0) {
          setSelectedOptionId(activeOpts[0].optionId);
          const times =
            activeOpts[0].departureTimes && activeOpts[0].departureTimes.length > 0
              ? activeOpts[0].departureTimes
              : generateDepartureTimes(
                  activity.scheduleConfig?.openTime || '09:00',
                  activity.scheduleConfig?.closeTime || '17:00',
                  activity.scheduleConfig?.slotIntervalMinutes || 60,
                  activeOpts[0].durationMinutes,
                );
          if (times.length > 0) setSelectedTime(times[0]);
        }
        setSlots(rows);
        const firstOpen = rows.find((s) => s.capacityTotal - s.capacityHeld - s.capacityBooked > 0);
        if (firstOpen) setSelectedSlotId(firstOpen.slotId);
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : 'Unable to load activity details.');
      })
      .finally(() => {
        if (active) setLoadingSlots(false);
      });
    return () => {
      active = false;
    };
  }, [activity.activityId, activity.imageUrl, activity.scheduleConfig, isCatalogPreview]);

  const useOptionMode = options.length > 0;
  const selectedOption = useMemo(
    () => options.find((o) => o.optionId === selectedOptionId) || options[0] || null,
    [options, selectedOptionId],
  );

  const availableDepartureTimes = useMemo(() => {
    if (!selectedOption) return [];
    if (selectedOption.departureTimes && selectedOption.departureTimes.length > 0) {
      return selectedOption.departureTimes;
    }
    return generateDepartureTimes(
      activity.scheduleConfig?.openTime || '09:00',
      activity.scheduleConfig?.closeTime || '17:00',
      activity.scheduleConfig?.slotIntervalMinutes || 60,
      selectedOption.durationMinutes,
    );
  }, [selectedOption, activity.scheduleConfig]);

  useEffect(() => {
    if (!selectedOption) return;
    if (availableDepartureTimes.length > 0 && !availableDepartureTimes.includes(selectedTime)) {
      setSelectedTime(availableDepartureTimes[0]);
    }
    if (quantity < (selectedOption.minParticipants || 1)) {
      setQuantity(selectedOption.minParticipants || 1);
    }
  }, [selectedOption, availableDepartureTimes, selectedTime, quantity]);

  const optionOpenCheck = useMemo(() => {
    if (!selectedOption) return { allowed: true as boolean, reason: undefined as string | undefined };
    return isOptionAvailableOnDate(selectedOption, activity, selectedDate);
  }, [selectedOption, activity, selectedDate]);
  const optionOpenOnDate = optionOpenCheck.allowed;

  // Live shared-inventory availability check whenever option, date, time, or guests change
  useEffect(() => {
    if (!useOptionMode || !selectedOption || !selectedDate || !selectedTime || !optionOpenOnDate) {
      setSharedCheck(null);
      return;
    }
    let active = true;
    setCheckingAvail(true);
    checkSharedAvailabilityForDeparture({
      option: selectedOption,
      resources,
      dateLabel: selectedDate,
      departureTime: selectedTime,
      participantCount: quantity,
    })
      .then((res) => {
        if (active) setSharedCheck(res);
      })
      .catch(() => {
        if (active) setSharedCheck(null);
      })
      .finally(() => {
        if (active) setCheckingAvail(false);
      });
    return () => {
      active = false;
    };
  }, [
    useOptionMode,
    selectedOption,
    resources,
    selectedDate,
    selectedTime,
    quantity,
    optionOpenOnDate,
  ]);

  // Hold timer for legacy mode
  useEffect(() => {
    if (!activeHold) return;
    const tick = () => {
      const remaining = Math.max(0, Math.floor((activeHold.expiresAtMs - Date.now()) / 1000));
      setHoldSecondsLeft(remaining);
      if (remaining === 0) {
        releaseInventoryHold(activeHold).catch(() => undefined);
        setActiveHold(null);
        setStep('select');
        setError('Your 15-minute slot hold expired. Please select a time slot again.');
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [activeHold]);

  const images = useMemo(() => {
    const gallery = media.filter((m) => m.type === 'image');
    if (gallery.length > 0) return gallery;
    return [
      {
        mediaId: 'cover',
        activityId: activity.activityId,
        supplierId: activity.supplierId,
        supplierOwnerUid: activity.supplierOwnerUid,
        type: 'image' as const,
        url: activeImageUrl || activity.imageUrl,
        caption: activity.title,
        sortOrder: 0,
        isFeatured: true,
        source: 'url' as const,
      },
    ];
  }, [media, activity, activeImageUrl]);
  const videos = useMemo(() => media.filter((m) => m.type === 'video'), [media]);

  const openLightboxAt = (index: number) => {
    setGalleryIdx(Math.max(0, Math.min(index, images.length - 1)));
    setGalleryOpen(true);
  };

  const unitsRequiredNow = useMemo(() => {
    if (!selectedOption) return 0;
    return calculateUnitsRequired({
      participantCount: quantity,
      participantsPerUnit: selectedOption.participantsPerUnit,
      pricingModel: selectedOption.pricingModel,
      unitsRequiredPerBooking: selectedOption.unitsRequiredPerBooking,
    });
  }, [selectedOption, quantity]);

  // Option mode pricing
  const availableAddons = useMemo(
    () => (activity.additionalInfo?.addons || []).filter((a) => a.active),
    [activity.additionalInfo],
  );
  const addonCalc = useMemo(() => {
    const selectedQtyMap: Record<string, number> = {};
    for (const id of selectedAddonIds) {
      selectedQtyMap[id] = 1;
    }
    return calculateAddonsTotalMinor(availableAddons, selectedQtyMap, quantity, unitsRequiredNow);
  }, [availableAddons, selectedAddonIds, quantity, unitsRequiredNow]);
  const optionBreakdown = useMemo(() => {
    if (!selectedOption) return null;
    return calculateOptionPriceBreakdown({
      unitPriceMinor: selectedOption.priceMinor,
      pricingModel: selectedOption.pricingModel,
      participantCount: quantity,
      participantsPerUnit: selectedOption.participantsPerUnit,
      addonsTotalMinor: addonCalc.totalMinor,
      commissionBps: activity.commissionBps ?? 2500,
      vatBps: 0,
    });
  }, [selectedOption, quantity, addonCalc.totalMinor, activity.commissionBps]);

  // Legacy mode pricing
  const packages = activity.packages?.length
    ? activity.packages
    : [{ name: 'Standard Experience', description: 'Base option', priceMultiplierPct: 100 }];
  const selectedPkg = packages[selectedPackageIdx] || packages[0];
  const selectedSlot = useMemo(
    () => slots.find((s) => s.slotId === selectedSlotId) || null,
    [slots, selectedSlotId],
  );
  const legacyUnitPriceMinor = useMemo(() => {
    const base = selectedSlot?.priceMinor ?? activity.basePriceMinor;
    return Math.round((base * selectedPkg.priceMultiplierPct) / 100);
  }, [selectedSlot, activity.basePriceMinor, selectedPkg.priceMultiplierPct]);
  const legacyTotalMinor = legacyUnitPriceMinor * quantity;
  const remainingForSlot = selectedSlot
    ? Math.max(0, selectedSlot.capacityTotal - selectedSlot.capacityHeld - selectedSlot.capacityBooked)
    : 0;

  const avgRating = useMemo(() => {
    if (reviews.length === 0) return null;
    const sum = reviews.reduce((s, r) => s + r.rating, 0);
    return (sum / reviews.length).toFixed(1);
  }, [reviews]);

  const ratingBreakdown = useMemo(() => {
    const counts = [5, 4, 3, 2, 1].map((stars) => ({
      stars,
      count: reviews.filter((r) => Math.round(r.rating) === stars).length,
    }));
    return counts;
  }, [reviews]);

  const filteredReviews = useMemo(() => {
    const q = reviewSearch.trim().toLowerCase();
    const rows = q
      ? reviews.filter((r) =>
          `${r.customerName} ${r.comment} ${r.supplierReply || ''}`.toLowerCase().includes(q),
        )
      : [...reviews];
    if (reviewSort === 'highest') return rows.sort((a, b) => b.rating - a.rating);
    if (reviewSort === 'lowest') return rows.sort((a, b) => a.rating - b.rating);
    return rows;
  }, [reviews, reviewSearch, reviewSort]);

  const similarActivities = useMemo(() => {
    const others = relatedActivities.filter((a) => a.activityId !== activity.activityId);
    const prioritized = [...others].sort((a, b) => {
      const aScore =
        (a.destination === activity.destination ? 2 : 0) +
        (a.category === activity.category ? 1 : 0);
      const bScore =
        (b.destination === activity.destination ? 2 : 0) +
        (b.category === activity.category ? 1 : 0);
      return bScore - aScore;
    });
    return prioritized.slice(0, 4);
  }, [relatedActivities, activity.activityId, activity.destination, activity.category]);

  const toggleAddon = (id: string) => {
    setSelectedAddonIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleShare = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: activity.title, text: activity.subtitle || activity.title, url });
        return;
      }
      await navigator.clipboard.writeText(`${activity.title} — ${url}`);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2200);
    } catch {
      // Ignore canceled share sheets
    }
  };

  const handleProceedOptionCheckout = () => {
    setError('');
    if (!user) {
      openAuthModal('user');
      return;
    }
    if (!user.emailVerified) {
      setError(
        'Please verify your email address before booking. Google Sign-In accounts are verified automatically.',
      );
      return;
    }
    if (!selectedOption) {
      setError('Please select an activity option.');
      return;
    }
    if (!optionOpenOnDate) {
      setError('This option does not operate on the selected date.');
      return;
    }
    if (sharedCheck && !sharedCheck.available) {
      setError(
        'Selected departure does not have enough shared fleet/resource capacity for your group.',
      );
      return;
    }
    setIdempotencyKey(randomId('idem', 10));
    setStep('checkout');
  };

  const handleConfirmSharedBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOption) return;
    setError('');
    if (leadName.trim().length < 2 || !leadEmail.includes('@')) {
      setError('Please enter valid lead guest name and email.');
      return;
    }
    setBusy(true);
    try {
      const result = await createSharedOptionBooking({
        activity,
        option: selectedOption,
        resources,
        dateLabel: selectedDate,
        departureTime: selectedTime,
        participantCount: quantity,
        selectedAddons: addonCalc.snapshots,
        addonsMinor: addonCalc.totalMinor,
        leadName,
        leadEmail,
        leadPhone,
        idempotencyKey,
      });
      setStep('done');
      setIssuedTicket({ ticket: result.ticket, qrSignature: result.qrSignature });
      onBookingCompleted();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to confirm booking. Please check availability and retry.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleReserveHold = async () => {
    setError('');
    if (!user) {
      openAuthModal('user');
      return;
    }
    if (!user.emailVerified) {
      setError(
        'Please verify your email address before booking. Google Sign-In accounts are verified automatically.',
      );
      return;
    }
    if (isCatalogPreview) {
      setError(
        'Sign in as the owner admin and seed the live catalog from Admin → Overview to test real Firestore holds and bookings.',
      );
      return;
    }
    if (!selectedSlot) {
      setError('Please choose an available date and time slot.');
      return;
    }
    if (quantity < 1 || quantity > remainingForSlot) {
      setError(`Choose between 1 and ${remainingForSlot} guest(s).`);
      return;
    }

    setBusy(true);
    try {
      const hold = await createInventoryHold({
        slotId: selectedSlot.slotId,
        activityId: activity.activityId,
        quantity,
      });
      setActiveHold(hold);
      setIdempotencyKey(randomId('idem', 10));
      setStep('checkout');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to place slot hold.');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelHold = async () => {
    if (activeHold) {
      await releaseInventoryHold(activeHold).catch(() => undefined);
      setActiveHold(null);
    }
    setStep('select');
  };

  const handleCompleteLegacyCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeHold || !selectedSlot) return;
    setError('');
    if (leadName.trim().length < 2 || !leadEmail.includes('@')) {
      setError('Please enter valid lead guest name and email.');
      return;
    }

    setBusy(true);
    try {
      const result = await confirmSandboxBooking({
        activity,
        slot: selectedSlot,
        hold: activeHold,
        packageName: selectedPkg.name,
        unitPriceMinor: legacyUnitPriceMinor,
        leadName,
        leadEmail,
        leadPhone,
        idempotencyKey,
      });
      setActiveHold(null);
      setStep('done');
      setIssuedTicket({ ticket: result.ticket, qrSignature: result.qrSignature });
      onBookingCompleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout failed. Please retry.');
    } finally {
      setBusy(false);
    }
  };

  const mins = Math.floor(holdSecondsLeft / 60);
  const secs = String(holdSecondsLeft % 60).padStart(2, '0');
  const mapCoords = activity.location;
  const osmEmbedUrl =
    mapCoords && typeof mapCoords.lat === 'number' && typeof mapCoords.lng === 'number'
      ? `https://www.openstreetmap.org/export/embed.html?bbox=${mapCoords.lng - 0.025}%2C${mapCoords.lat - 0.015}%2C${mapCoords.lng + 0.025}%2C${mapCoords.lat + 0.015}&layer=mapnik&marker=${mapCoords.lat}%2C${mapCoords.lng}`
      : null;

  const activePolicy = selectedOption?.cancellationPolicy || activity.cancellationPolicy;
  const activeDuration = selectedOption
    ? formatDurationMinutes(selectedOption.durationMinutes)
    : activity.durationLabel;
  const languagesText =
    activity.categoryConfig?.languages && activity.categoryConfig.languages.length > 0
      ? activity.categoryConfig.languages.join(', ')
      : 'English';
  const fullBodyText = (activity.richDescription || activity.description || '').trim();
  const isLongDescription = fullBodyText.length > 420;
  const extraInfo = activity.additionalInfo;
  const hasImportantInfo =
    (extraInfo?.whatToBring && extraInfo.whatToBring.length > 0) ||
    (extraInfo?.knowBeforeYouGo && extraInfo.knowBeforeYouGo.length > 0) ||
    Boolean(extraInfo?.safetyGuidelines) ||
    Boolean(activity.bookingRequirements?.dressCode) ||
    Boolean(activity.bookingRequirements?.healthRestrictions);

  const displayedPriceMinor =
    useOptionMode && selectedOption ? selectedOption.priceMinor : legacyUnitPriceMinor;

  return (
    <div className="bg-rtg-canvas">
      <div className="max-w-6xl mx-auto px-6 py-8 lg:py-10">
        {/* Top Breadcrumb & Quick Actions */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-xs text-rtg-text-muted">
            <button
              type="button"
              onClick={() => {
                if (activeHold) releaseInventoryHold(activeHold).catch(() => undefined);
                onBack();
              }}
              className="inline-flex items-center gap-1.5 font-medium text-rtg-text hover:text-rtg-accent transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Experiences
            </button>
            <span aria-hidden="true">/</span>
            <button
              type="button"
              onClick={() => {
                if (activeHold) releaseInventoryHold(activeHold).catch(() => undefined);
                if (onFilterDestination) onFilterDestination(activity.destination);
                else onBack();
              }}
              className="hover:text-rtg-text transition-colors"
            >
              {activity.destination}
            </button>
            <span aria-hidden="true">/</span>
            <span className="text-rtg-text-secondary">{activity.category}</span>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => toggleSaved(activity.activityId)}
              aria-pressed={isSaved}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-rtg-border bg-rtg-surface text-xs font-medium text-rtg-text hover:border-rtg-border-strong transition-colors"
            >
              <Heart
                className={`w-3.5 h-3.5 ${isSaved ? 'fill-rtg-accent text-rtg-accent' : 'text-rtg-text-secondary'}`}
                aria-hidden="true"
              />
              {isSaved ? 'Saved' : 'Add to wishlist'}
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-rtg-border bg-rtg-surface text-xs font-medium text-rtg-text hover:border-rtg-border-strong transition-colors"
            >
              <Share2 className="w-3.5 h-3.5 text-rtg-text-secondary" aria-hidden="true" />
              {copiedShare ? 'Link copied' : 'Share'}
            </button>
          </div>
        </div>

        {/* Title Header Block */}
        <header className="mb-6">
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-rtg-accent mb-2">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            Verified on Rango Travel Guide · {activity.destination}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl lg:text-[44px] font-semibold text-rtg-text leading-[1.08] max-w-4xl mb-3">
            {activity.title}
          </h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-rtg-text-secondary">
            {avgRating ? (
              <a
                href="#reviews-section"
                className="inline-flex items-center gap-1.5 font-semibold text-rtg-text hover:text-rtg-accent transition-colors"
              >
                <span className="inline-flex items-center gap-0.5 text-rtg-accent">
                  <Star className="w-3.5 h-3.5 fill-rtg-accent" aria-hidden="true" />
                  {avgRating}
                </span>
                <span className="underline underline-offset-2 font-normal text-rtg-text-secondary tabular-nums">
                  {reviews.length} {reviews.length === 1 ? 'review' : 'reviews'}
                </span>
              </a>
            ) : (
              <span className="text-rtg-text-muted">Curated UAE Experience</span>
            )}
            <span aria-hidden="true">·</span>
            <span>
              Activity provider:{' '}
              <strong className="font-medium text-rtg-text">{activity.supplierName}</strong>
            </span>
          </div>
        </header>

        {/* Full-Width Bento Photo Gallery */}
        <section aria-label="Activity photos" className="mb-10">
          {images.length === 1 ? (
            <button
              type="button"
              onClick={() => openLightboxAt(0)}
              className="group relative block w-full aspect-[16/9] max-h-[460px] rounded-2xl overflow-hidden bg-rtg-surface-subtle border border-rtg-border focus-visible:outline-none"
            >
              <SafeImage
                src={images[0].url}
                alt={activity.title}
                fallbackLabel={activity.title}
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              />
            </button>
          ) : images.length <= 3 ? (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 rounded-2xl overflow-hidden">
              <button
                type="button"
                onClick={() => openLightboxAt(0)}
                className="group md:col-span-7 aspect-[16/10] md:aspect-auto md:h-[400px] overflow-hidden bg-rtg-surface-subtle relative"
              >
                <SafeImage
                  src={images[0].url}
                  alt={images[0].caption || activity.title}
                  fallbackLabel={activity.title}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
              </button>
              <div className="md:col-span-5 grid grid-cols-2 md:grid-cols-1 gap-2.5 md:h-[400px]">
                {images.slice(1, 3).map((img, i) => (
                  <button
                    key={img.mediaId}
                    type="button"
                    onClick={() => openLightboxAt(i + 1)}
                    className="group relative overflow-hidden bg-rtg-surface-subtle h-44 md:h-auto"
                  >
                    <SafeImage
                      src={img.url}
                      alt={img.caption || activity.title}
                      fallbackLabel={activity.title}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    {i === images.slice(1, 3).length - 1 && (
                      <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rtg-primary/90 text-white text-xs font-medium shadow-sm">
                        <Images className="w-3.5 h-3.5" aria-hidden="true" />
                        View all ({images.length})
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 rounded-2xl overflow-hidden">
              <button
                type="button"
                onClick={() => openLightboxAt(0)}
                className="group md:col-span-6 aspect-[4/3] md:aspect-auto md:h-[410px] overflow-hidden bg-rtg-surface-subtle"
              >
                <SafeImage
                  src={images[0].url}
                  alt={images[0].caption || activity.title}
                  fallbackLabel={activity.title}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
              </button>
              <div className="md:col-span-6 grid grid-cols-2 gap-2.5 md:h-[410px]">
                {images.slice(1, 5).map((img, idx) => (
                  <button
                    key={img.mediaId}
                    type="button"
                    onClick={() => openLightboxAt(idx + 1)}
                    className="group relative overflow-hidden bg-rtg-surface-subtle aspect-[4/3] md:aspect-auto"
                  >
                    <SafeImage
                      src={img.url}
                      alt={img.caption || activity.title}
                      fallbackLabel={activity.title}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    {idx === 3 && (
                      <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rtg-primary/90 text-white text-xs font-medium shadow-sm">
                        <Images className="w-3.5 h-3.5" aria-hidden="true" />
                        View all ({images.length})
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Main 2-Column Content + Sticky Booking Card */}
        <div className="grid lg:grid-cols-12 gap-10 items-start">
          {/* Left 8 Columns: Structured Information */}
          <div className="lg:col-span-8 space-y-10">
            {/* Lead Intro */}
            {activity.subtitle && (
              <p className="text-base sm:text-lg text-rtg-text leading-relaxed">
                {activity.subtitle}
              </p>
            )}

            {/* About This Activity — 2x2 Key Specs */}
            <section className="rounded-2xl bg-rtg-surface border border-rtg-border p-6">
              <h2 className="text-base font-semibold text-rtg-text mb-5">About this activity</h2>
              <div className="grid sm:grid-cols-2 gap-6">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="w-4 h-4 text-rtg-accent mt-0.5 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-semibold text-rtg-text">Cancellation policy</p>
                    <p className="text-xs text-rtg-text-secondary mt-0.5 leading-relaxed">
                      {policyLabel(activePolicy)}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <QrCode className="w-4 h-4 text-rtg-accent mt-0.5 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-semibold text-rtg-text">
                      {selectedOption?.confirmationMethod === 'manual' ||
                      activity.bookingRequirements?.confirmationMethod === 'manual'
                        ? 'Operator confirmation'
                        : 'Instant QR ticket'}
                    </p>
                    <p className="text-xs text-rtg-text-secondary mt-0.5 leading-relaxed">
                      Show your mobile QR ticket at check-in; capacity reserved immediately on
                      booking.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Clock className="w-4 h-4 text-rtg-accent mt-0.5 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-semibold text-rtg-text">
                      Duration · {activeDuration}
                    </p>
                    <p className="text-xs text-rtg-text-secondary mt-0.5 leading-relaxed">
                      Check availability in the booking panel for available departure times.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Globe className="w-4 h-4 text-rtg-accent mt-0.5 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-semibold text-rtg-text">Host &amp; languages</p>
                    <p className="text-xs text-rtg-text-secondary mt-0.5 leading-relaxed">
                      {languagesText} · Operated by {activity.supplierName}
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Quick Traveler Highlights (when reviews exist) */}
            {reviews.length > 0 && (
              <section>
                <div className="flex items-baseline justify-between gap-4 mb-4">
                  <h2 className="text-lg font-semibold text-rtg-text">What travelers loved</h2>
                  <a
                    href="#reviews-section"
                    className="text-xs font-semibold text-rtg-accent hover:text-rtg-accent-hover underline underline-offset-2"
                  >
                    See all reviews ({reviews.length})
                  </a>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  {reviews.slice(0, 2).map((rev) => (
                    <div
                      key={`highlight-${rev.reviewId}`}
                      className="rounded-xl bg-rtg-surface border border-rtg-border p-4 space-y-2.5"
                    >
                      <div className="flex items-center gap-1 text-rtg-accent">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            className={`w-3.5 h-3.5 ${
                              i < Math.round(rev.rating) ? 'fill-rtg-accent' : 'text-rtg-border-strong'
                            }`}
                            aria-hidden="true"
                          />
                        ))}
                        <span className="ml-1 text-xs font-semibold text-rtg-text tabular-nums">
                          {rev.rating}
                        </span>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <span className="w-8 h-8 rounded-full bg-rtg-primary text-white text-xs font-semibold flex items-center justify-center shrink-0">
                          {rev.customerName.trim().charAt(0).toUpperCase() || 'G'}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-rtg-text truncate">
                            {rev.customerName}
                          </p>
                          <p className="text-[11px] text-rtg-text-muted">
                            {formatTimestamp(rev.createdAt)} · Verified booking
                          </p>
                        </div>
                      </div>
                      <p className="text-xs text-rtg-text-secondary leading-relaxed line-clamp-3">
                        {rev.comment}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Editorial Left-Label / Right-Content Sections */}
            <div className="divide-y divide-rtg-border border-t border-rtg-border">
              {/* Highlights */}
              {activity.highlights && activity.highlights.length > 0 && (
                <section className="py-7 grid sm:grid-cols-12 gap-4">
                  <h2 className="sm:col-span-3 text-sm font-semibold text-rtg-text">Highlights</h2>
                  <ul className="sm:col-span-9 space-y-2.5">
                    {activity.highlights.map((h, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 text-sm text-rtg-text">
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-rtg-accent mt-2 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {/* Full Description */}
              {fullBodyText && (
                <section className="py-7 grid sm:grid-cols-12 gap-4">
                  <h2 className="sm:col-span-3 text-sm font-semibold text-rtg-text">
                    Full description
                  </h2>
                  <div className="sm:col-span-9 space-y-3">
                    <p
                      className={`text-sm text-rtg-text-secondary leading-relaxed whitespace-pre-line ${
                        !descExpanded && isLongDescription ? 'line-clamp-5' : ''
                      }`}
                    >
                      {fullBodyText}
                    </p>
                    {isLongDescription && (
                      <button
                        type="button"
                        onClick={() => setDescExpanded((v) => !v)}
                        className="text-xs font-semibold text-rtg-accent hover:text-rtg-accent-hover underline underline-offset-2"
                      >
                        {descExpanded ? 'Show less' : 'See more'}
                      </button>
                    )}
                  </div>
                </section>
              )}

              {/* Includes / Exclusions */}
              {((activity.inclusions && activity.inclusions.length > 0) ||
                (activity.exclusions && activity.exclusions.length > 0)) && (
                <section className="py-7 grid sm:grid-cols-12 gap-4">
                  <h2 className="sm:col-span-3 text-sm font-semibold text-rtg-text">Includes</h2>
                  <div className="sm:col-span-9 space-y-2.5">
                    {activity.inclusions?.map((inc, idx) => (
                      <div key={`inc-${idx}`} className="flex items-start gap-2.5 text-sm text-rtg-text">
                        <Check
                          className="w-4 h-4 text-rtg-success shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{inc}</span>
                      </div>
                    ))}
                    {activity.exclusions?.map((exc, idx) => (
                      <div
                        key={`exc-${idx}`}
                        className="flex items-start gap-2.5 text-sm text-rtg-text-secondary"
                      >
                        <X className="w-4 h-4 text-rtg-danger shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{exc}</span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Not suitable for */}
              {extraInfo?.notSuitableFor && extraInfo.notSuitableFor.length > 0 && (
                <section className="py-7 grid sm:grid-cols-12 gap-4">
                  <h2 className="sm:col-span-3 text-sm font-semibold text-rtg-text">
                    Not suitable for
                  </h2>
                  <ul className="sm:col-span-9 space-y-2">
                    {extraInfo.notSuitableFor.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 text-sm text-rtg-text-secondary">
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-rtg-border-strong mt-2 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {/* Video preview */}
              {videos.length > 0 && (
                <section className="py-7 grid sm:grid-cols-12 gap-4">
                  <h2 className="sm:col-span-3 text-sm font-semibold text-rtg-text">
                    Video preview
                  </h2>
                  <div className="sm:col-span-9 grid sm:grid-cols-2 gap-3">
                    {videos.map((v) => {
                      const embed = getVideoEmbedUrl(v.url);
                      if (!embed) return null;
                      return (
                        <div
                          key={v.mediaId}
                          className="aspect-video rounded-xl border border-rtg-border overflow-hidden bg-black"
                        >
                          <iframe
                            src={embed}
                            title={v.caption || activity.title}
                            className="w-full h-full"
                            allowFullScreen
                            loading="lazy"
                          />
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Meeting Point & Map */}
              <section className="py-7 grid sm:grid-cols-12 gap-4">
                <h2 className="sm:col-span-3 text-sm font-semibold text-rtg-text">Meeting point</h2>
                <div className="sm:col-span-9 grid md:grid-cols-12 gap-5 items-start">
                  <div className={`${osmEmbedUrl ? 'md:col-span-6' : 'md:col-span-12'} space-y-2`}>
                    <p className="text-sm font-medium text-rtg-text">
                      {activity.location?.address || activity.meetingPoint}
                    </p>
                    {activity.location?.landmark && (
                      <p className="text-xs text-rtg-text-secondary">
                        Landmark: {activity.location.landmark}
                      </p>
                    )}
                    {activity.location?.meetingInstructions && (
                      <p className="text-xs text-rtg-text-secondary leading-relaxed">
                        {activity.location.meetingInstructions}
                      </p>
                    )}
                    {activity.location?.parkingInfo && (
                      <p className="text-xs text-rtg-text-muted">
                        Parking: {activity.location.parkingInfo}
                      </p>
                    )}
                    {activity.location?.pickupAvailable && (
                      <p className="text-xs text-rtg-success font-medium">
                        Pickup available{activity.location.pickupZones ? ` · ${activity.location.pickupZones}` : ''}
                      </p>
                    )}
                    {mapCoords && typeof mapCoords.lat === 'number' && typeof mapCoords.lng === 'number' && (
                      <a
                        href={safeHttpUrl(
                          `https://www.google.com/maps?q=${mapCoords.lat},${mapCoords.lng}`,
                        )}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-rtg-accent hover:text-rtg-accent-hover underline underline-offset-2 pt-1"
                      >
                        <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                        Open in Google Maps
                      </a>
                    )}
                  </div>

                  {osmEmbedUrl && (
                    <div className="md:col-span-6 aspect-[16/10] rounded-xl border border-rtg-border overflow-hidden bg-rtg-surface-subtle">
                      <iframe
                        title="Meeting point map"
                        src={osmEmbedUrl}
                        className="w-full h-full"
                        loading="lazy"
                      />
                    </div>
                  )}
                </div>
              </section>

              {/* Important Information */}
              {hasImportantInfo && (
                <section className="py-7 grid sm:grid-cols-12 gap-4">
                  <h2 className="sm:col-span-3 text-sm font-semibold text-rtg-text">
                    Important information
                  </h2>
                  <div className="sm:col-span-9 space-y-5 text-sm">
                    {extraInfo?.whatToBring && extraInfo.whatToBring.length > 0 && (
                      <div>
                        <h3 className="text-xs font-semibold text-rtg-text mb-2">What to bring</h3>
                        <ul className="space-y-1.5 text-xs text-rtg-text-secondary">
                          {extraInfo.whatToBring.map((w, i) => (
                            <li key={i} className="flex items-start gap-2">
                              <span className="w-1.5 h-1.5 rounded-full bg-rtg-accent mt-1.5 shrink-0" />
                              <span>{w}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {extraInfo?.knowBeforeYouGo && extraInfo.knowBeforeYouGo.length > 0 && (
                      <div>
                        <h3 className="text-xs font-semibold text-rtg-text mb-2">
                          Know before you go
                        </h3>
                        <ul className="space-y-1.5 text-xs text-rtg-text-secondary">
                          {extraInfo.knowBeforeYouGo.map((k, i) => (
                            <li key={i} className="flex items-start gap-2">
                              <span className="w-1.5 h-1.5 rounded-full bg-rtg-accent mt-1.5 shrink-0" />
                              <span>{k}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {(extraInfo?.safetyGuidelines || activity.bookingRequirements?.dressCode) && (
                      <div className="rounded-xl bg-rtg-surface-muted border border-rtg-border p-4 space-y-2 text-xs text-rtg-text-secondary">
                        {activity.bookingRequirements?.dressCode && (
                          <p>
                            <strong className="text-rtg-text">Dress code:</strong>{' '}
                            {activity.bookingRequirements.dressCode}
                          </p>
                        )}
                        {extraInfo?.safetyGuidelines && (
                          <p>
                            <strong className="text-rtg-text">Safety guidelines:</strong>{' '}
                            {extraInfo.safetyGuidelines}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </section>
              )}

              {/* FAQs */}
              {extraInfo?.faqs && extraInfo.faqs.length > 0 && (
                <section className="py-7 grid sm:grid-cols-12 gap-4">
                  <h2 className="sm:col-span-3 text-sm font-semibold text-rtg-text">
                    Frequently asked questions
                  </h2>
                  <div className="sm:col-span-9 divide-y divide-rtg-border rounded-xl border border-rtg-border bg-rtg-surface">
                    {extraInfo.faqs.map((faq, idx) => (
                      <details key={idx} className="group p-4">
                        <summary className="cursor-pointer list-none flex items-center justify-between gap-4 text-sm font-medium text-rtg-text">
                          <span>{faq.question}</span>
                          <span className="text-xs text-rtg-text-muted group-open:hidden">+</span>
                          <span className="text-xs text-rtg-text-muted hidden group-open:inline">
                            −
                          </span>
                        </summary>
                        <p className="text-xs text-rtg-text-secondary mt-2 leading-relaxed">
                          {faq.answer}
                        </p>
                      </details>
                    ))}
                  </div>
                </section>
              )}
            </div>
          </div>

          {/* Right 4 Columns: Sticky Rounded Booking & Sandbox Checkout Card */}
          <aside className="lg:col-span-4 lg:sticky lg:top-20">
            <div className="rounded-2xl bg-rtg-surface border border-rtg-border shadow-[0_10px_30px_rgba(15,23,42,0.08)] p-6">
              {error && (
                <div
                  role="alert"
                  className="mb-4 rounded-xl border border-rtg-danger-border bg-rtg-danger-soft px-3.5 py-2.5 text-xs text-rtg-danger leading-relaxed"
                >
                  {error}
                </div>
              )}

              {/* Price Banner */}
              {step === 'select' && (
                <div className="flex items-baseline justify-between gap-3 border-b border-rtg-border pb-4 mb-5">
                  <div>
                    <span className="text-xs text-rtg-text-muted">From</span>
                    <p className="text-2xl font-bold text-rtg-text tabular-nums">
                      {formatAed(displayedPriceMinor)}
                    </p>
                    <span className="text-[11px] text-rtg-text-secondary">
                      {useOptionMode && selectedOption
                        ? `${humanizeStatus(selectedOption.pricingModel)} · ${formatDurationMinutes(selectedOption.durationMinutes)} · All taxes & fees included`
                        : 'per guest · All taxes & fees included'}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-rtg-accent">Asia/Dubai</span>
                </div>
              )}

              {/* MULTI-OPTION + SHARED INVENTORY FLOW */}
              {useOptionMode && selectedOption && optionBreakdown && step === 'select' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-rtg-text mb-2">
                      Choose option
                    </label>
                    <div className="space-y-2">
                      {options.map((opt) => (
                        <button
                          key={opt.optionId}
                          type="button"
                          onClick={() => setSelectedOptionId(opt.optionId)}
                          className={`w-full text-left px-3.5 py-2.5 rounded-xl border transition-colors ${
                            selectedOption.optionId === opt.optionId
                              ? 'border-rtg-primary bg-rtg-surface-muted ring-1 ring-rtg-primary'
                              : 'border-rtg-border hover:border-rtg-border-strong'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-rtg-text">
                            <span>{opt.name}</span>
                            <span className="font-mono tabular-nums shrink-0">
                              {formatAed(opt.priceMinor)}
                            </span>
                          </div>
                          <p className="text-[11px] text-rtg-text-secondary mt-0.5">
                            {formatDurationMinutes(opt.durationMinutes)} ·{' '}
                            {humanizeStatus(opt.pricingModel)} ·{' '}
                            {humanizeStatus(opt.confirmationMethod)}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Participants */}
                  <div className="flex items-center justify-between rounded-xl border border-rtg-border px-3.5 py-2.5">
                    <div>
                      <span className="text-xs font-semibold text-rtg-text inline-flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-rtg-accent" aria-hidden="true" />
                        Participants
                      </span>
                      {selectedOption.participantsPerUnit > 1 && (
                        <p className="text-[11px] text-rtg-text-muted">
                          {unitsRequiredNow} unit(s) ({selectedOption.participantsPerUnit}/unit)
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Decrease participants"
                        onClick={() =>
                          setQuantity((q) => Math.max(selectedOption.minParticipants || 1, q - 1))
                        }
                        className="w-8 h-8 rounded-lg border border-rtg-border text-sm text-rtg-text hover:bg-rtg-surface-subtle"
                      >
                        −
                      </button>
                      <span className="w-8 text-center font-mono text-sm font-semibold tabular-nums">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        aria-label="Increase participants"
                        onClick={() =>
                          setQuantity((q) => Math.min(selectedOption.maxParticipants || 50, q + 1))
                        }
                        className="w-8 h-8 rounded-lg border border-rtg-border text-sm text-rtg-text hover:bg-rtg-surface-subtle"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Date */}
                  <div>
                    <label
                      htmlFor="rtg-detail-date"
                      className="block text-xs font-semibold text-rtg-text mb-1.5 inline-flex items-center gap-1.5"
                    >
                      <Calendar className="w-3.5 h-3.5 text-rtg-accent" aria-hidden="true" />
                      Select date
                    </label>
                    <input
                      id="rtg-detail-date"
                      type="date"
                      value={selectedDate}
                      min={addDaysIsoDate(0)}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-rtg-border bg-rtg-surface font-mono text-xs text-rtg-text focus:outline-none focus:border-rtg-accent"
                    />
                    {!optionOpenOnDate && (
                      <p className="text-[11px] text-rtg-danger mt-1">
                        Unavailable on this date (weekday, blocked date, or seasonal window).
                      </p>
                    )}
                  </div>

                  {/* Departure times */}
                  {availableDepartureTimes.length > 0 && optionOpenOnDate && (
                    <div>
                      <label className="block text-xs font-semibold text-rtg-text mb-1.5">
                        Departure time (GST)
                      </label>
                      <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto pr-1">
                        {availableDepartureTimes.map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setSelectedTime(t)}
                            className={`px-3 py-1.5 rounded-lg border font-mono text-xs tabular-nums transition-colors ${
                              selectedTime === t
                                ? 'border-rtg-primary bg-rtg-primary text-white'
                                : 'border-rtg-border text-rtg-text hover:border-rtg-border-strong'
                            }`}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Shared Inventory Status */}
                  {optionOpenOnDate && selectedTime && (
                    <div
                      className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                        checkingAvail
                          ? 'border-rtg-border bg-rtg-surface-muted text-rtg-text-secondary'
                          : sharedCheck?.available
                            ? 'border-rtg-success-border bg-rtg-success-soft text-rtg-success'
                            : sharedCheck
                              ? 'border-rtg-danger-border bg-rtg-danger-soft text-rtg-danger'
                              : 'border-rtg-border bg-rtg-surface-muted text-rtg-text-secondary'
                      }`}
                    >
                      {checkingAvail ? (
                        'Checking live shared fleet inventory…'
                      ) : sharedCheck ? (
                        <div className="space-y-1">
                          <p className="font-semibold">
                            {sharedCheck.available
                              ? `Available · ${sharedCheck.unitsRequired} unit(s) ready`
                              : 'Insufficient capacity for this time'}
                          </p>
                          <p className="text-[11px] opacity-90">
                            Window: {sharedCheck.windowLabel}
                          </p>
                          {sharedCheck.perResource.map((r) => (
                            <p key={r.resourceId} className="text-[11px] font-mono tabular-nums">
                              {r.name}: {r.available} / {r.total} free
                            </p>
                          ))}
                        </div>
                      ) : (
                        'Select date and time to check shared availability.'
                      )}
                    </div>
                  )}

                  {/* Optional Add-ons */}
                  {availableAddons.length > 0 && (
                    <div>
                      <label className="block text-xs font-semibold text-rtg-text mb-2">
                        Optional add-ons
                      </label>
                      <div className="space-y-1.5">
                        {availableAddons.map((addon) => (
                          <label
                            key={addon.addonId}
                            className="flex items-center justify-between gap-2 rounded-xl border border-rtg-border px-3 py-2 text-xs cursor-pointer hover:bg-rtg-surface-muted"
                          >
                            <span className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={selectedAddonIds.includes(addon.addonId)}
                                onChange={() => toggleAddon(addon.addonId)}
                              />
                              <span className="text-rtg-text">{addon.name}</span>
                            </span>
                            <span className="font-mono text-rtg-text-secondary shrink-0 tabular-nums">
                              +{formatAed(addon.priceMinor)}
                            </span>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Total Summary */}
                  <div className="border-t border-rtg-border pt-3.5 space-y-1.5 text-xs">
                    <div className="flex justify-between text-rtg-text-secondary">
                      <span>Option subtotal</span>
                      <span className="font-mono tabular-nums">
                        {formatAed(optionBreakdown.baseGrossMinor)}
                      </span>
                    </div>
                    {addonCalc.totalMinor > 0 && (
                      <div className="flex justify-between text-rtg-text-secondary">
                        <span>Add-ons</span>
                        <span className="font-mono tabular-nums">
                          {formatAed(addonCalc.totalMinor)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between font-semibold text-sm text-rtg-text pt-2 border-t border-rtg-border/70">
                      <span>Total</span>
                      <span className="font-mono tabular-nums">
                        {formatAed(optionBreakdown.grossMinor)}
                      </span>
                    </div>
                    <p className="text-[11px] text-rtg-text-muted text-right">
                      All taxes and fees included
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={
                      busy ||
                      checkingAvail ||
                      !optionOpenOnDate ||
                      (sharedCheck !== null && !sharedCheck.available)
                    }
                    onClick={handleProceedOptionCheckout}
                    className="w-full py-3 px-4 rounded-full bg-rtg-primary text-white text-sm font-semibold hover:bg-rtg-primary-hover active:bg-rtg-primary-active transition-colors disabled:opacity-50"
                  >
                    {user ? 'Continue to Sandbox Checkout' : 'Sign In to Book'}
                  </button>
                </div>
              )}

              {useOptionMode && selectedOption && optionBreakdown && step === 'checkout' && (
                <form onSubmit={handleConfirmSharedBooking} className="space-y-4">
                  <div className="border-b border-rtg-border pb-3">
                    <p className="text-xs text-rtg-accent font-semibold">
                      Step 2 · Sandbox Checkout
                    </p>
                    <p className="text-sm font-semibold text-rtg-text mt-0.5">
                      {selectedOption.name}
                    </p>
                    <p className="text-xs font-mono text-rtg-text-secondary tabular-nums">
                      {selectedDate} · {selectedTime} (GST) · {quantity} guest(s)
                    </p>
                  </div>

                  <div className="rounded-xl border border-rtg-accent/35 bg-rtg-accent-soft/60 p-3 text-xs text-rtg-text leading-relaxed">
                    <strong>Atomic shared-inventory booking:</strong> Confirming verifies
                    overlapping resource availability in Firestore, issues a QR ticket, and logs
                    minor-unit ledger entries (sandbox mode).
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-rtg-text mb-1">
                      Lead guest full name
                    </label>
                    <input
                      type="text"
                      required
                      value={leadName}
                      onChange={(e) => setLeadName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-rtg-border text-sm focus:outline-none focus:border-rtg-accent"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-rtg-text mb-1">
                      Email for ticket log
                    </label>
                    <input
                      type="email"
                      required
                      value={leadEmail}
                      onChange={(e) => setLeadEmail(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-rtg-border text-sm focus:outline-none focus:border-rtg-accent"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-rtg-text mb-1">
                      Phone (optional)
                    </label>
                    <input
                      type="tel"
                      value={leadPhone}
                      onChange={(e) => setLeadPhone(e.target.value)}
                      placeholder="+971 50 000 0000"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-rtg-border text-sm focus:outline-none focus:border-rtg-accent"
                    />
                  </div>

                  <div className="border-t border-rtg-border pt-3 space-y-1 text-xs">
                    <div className="flex justify-between text-rtg-text-secondary">
                      <span>Units reserved</span>
                      <span className="font-mono tabular-nums">{unitsRequiredNow}</span>
                    </div>
                    <div className="flex justify-between text-rtg-text-secondary">
                      <span>Cancellation policy</span>
                      <span className="text-right">{policyShortLabel(activePolicy)}</span>
                    </div>
                    <div className="flex justify-between font-semibold text-sm text-rtg-text pt-2 border-t border-rtg-border">
                      <span>Total (Sandbox)</span>
                      <span className="font-mono tabular-nums">
                        {formatAed(optionBreakdown.grossMinor)}
                      </span>
                    </div>
                    <p className="text-[11px] text-rtg-text-muted text-right">
                      All taxes and fees included
                    </p>
                  </div>

                  <div className="flex gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setStep('select')}
                      className="py-2.5 px-4 rounded-full border border-rtg-border text-xs font-semibold text-rtg-text hover:bg-rtg-surface-muted"
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="flex-1 py-2.5 px-4 rounded-full bg-rtg-primary text-white text-xs font-semibold hover:bg-rtg-primary-hover disabled:opacity-60"
                    >
                      {busy ? 'Locking inventory & booking…' : 'Complete Sandbox Booking'}
                    </button>
                  </div>
                </form>
              )}

              {/* LEGACY SLOT FLOW */}
              {!useOptionMode && step === 'select' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-rtg-text mb-2">
                      Package
                    </label>
                    <div className="space-y-2">
                      {packages.map((pkg, idx) => (
                        <button
                          key={pkg.name}
                          type="button"
                          onClick={() => setSelectedPackageIdx(idx)}
                          className={`w-full text-left px-3.5 py-2.5 rounded-xl border transition-colors ${
                            selectedPackageIdx === idx
                              ? 'border-rtg-primary bg-rtg-surface-muted ring-1 ring-rtg-primary'
                              : 'border-rtg-border hover:border-rtg-border-strong'
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs font-semibold text-rtg-text">
                            <span>{pkg.name}</span>
                            <span className="font-mono tabular-nums">
                              {formatAed(
                                Math.round(
                                  ((selectedSlot?.priceMinor ?? activity.basePriceMinor) *
                                    pkg.priceMultiplierPct) /
                                    100,
                                ),
                              )}
                            </span>
                          </div>
                          <p className="text-[11px] text-rtg-text-secondary mt-0.5">
                            {pkg.description}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Participants */}
                  <div className="flex items-center justify-between rounded-xl border border-rtg-border px-3.5 py-2.5">
                    <span className="text-xs font-semibold text-rtg-text inline-flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-rtg-accent" aria-hidden="true" />
                      Participants
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Decrease guests"
                        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                        className="w-8 h-8 rounded-lg border border-rtg-border text-sm text-rtg-text hover:bg-rtg-surface-subtle"
                      >
                        −
                      </button>
                      <span className="w-8 text-center font-mono text-sm font-semibold tabular-nums">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        aria-label="Increase guests"
                        onClick={() =>
                          setQuantity((q) => Math.min(remainingForSlot || 10, 20, q + 1))
                        }
                        className="w-8 h-8 rounded-lg border border-rtg-border text-sm text-rtg-text hover:bg-rtg-surface-subtle"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-rtg-text mb-2 inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-rtg-accent" aria-hidden="true" />
                      Available dates &amp; times
                    </label>
                    {loadingSlots ? (
                      <p className="text-xs text-rtg-text-secondary py-2">
                        Loading live slot availability…
                      </p>
                    ) : slots.length === 0 ? (
                      <p className="text-xs text-rtg-text-secondary rounded-xl border border-rtg-border bg-rtg-surface-muted p-3 leading-relaxed">
                        {isCatalogPreview
                          ? 'Preview catalog item. Seed live inventory in the Admin portal to reserve real Firestore slots.'
                          : 'No active departure slots published yet for this activity.'}
                      </p>
                    ) : (
                      <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                        {slots.map((slot) => {
                          const avail =
                            slot.capacityTotal - slot.capacityHeld - slot.capacityBooked;
                          const disabled = avail <= 0;
                          const active = selectedSlotId === slot.slotId;
                          return (
                            <button
                              key={slot.slotId}
                              type="button"
                              disabled={disabled}
                              onClick={() => {
                                setSelectedSlotId(slot.slotId);
                                if (quantity > avail) setQuantity(Math.max(1, avail));
                              }}
                              className={`px-3 py-2 rounded-xl border text-left transition-colors ${
                                disabled
                                  ? 'border-rtg-border bg-rtg-surface-muted text-rtg-text-disabled cursor-not-allowed'
                                  : active
                                    ? 'border-rtg-primary bg-rtg-primary text-white'
                                    : 'border-rtg-border text-rtg-text hover:border-rtg-border-strong'
                              }`}
                            >
                              <div className="font-mono text-xs tabular-nums">{slot.dateLabel}</div>
                              <div className="text-[11px] opacity-85 tabular-nums">
                                {slot.timeLabel} · {disabled ? 'Full' : `${avail} left`}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="border-t border-rtg-border pt-3.5 space-y-1.5 text-xs">
                    <div className="flex justify-between text-rtg-text-secondary">
                      <span>
                        {formatAed(legacyUnitPriceMinor)} × {quantity} guest(s)
                      </span>
                      <span className="font-mono tabular-nums">{formatAed(legacyTotalMinor)}</span>
                    </div>
                    <div className="flex justify-between font-semibold text-sm text-rtg-text pt-2 border-t border-rtg-border/70">
                      <span>Total</span>
                      <span className="font-mono tabular-nums">{formatAed(legacyTotalMinor)}</span>
                    </div>
                    <p className="text-[11px] text-rtg-text-muted text-right">
                      All taxes and fees included
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleReserveHold}
                    className="w-full py-3 px-4 rounded-full bg-rtg-primary text-white text-sm font-semibold hover:bg-rtg-primary-hover transition-colors disabled:opacity-60"
                  >
                    {busy
                      ? 'Reserving capacity…'
                      : user
                        ? 'Check Availability & Continue'
                        : 'Sign In to Reserve Slot'}
                  </button>
                </div>
              )}

              {!useOptionMode && step === 'checkout' && activeHold && selectedSlot && (
                <form onSubmit={handleCompleteLegacyCheckout} className="space-y-4">
                  <div className="flex items-center justify-between border-b border-rtg-border pb-3">
                    <div>
                      <p className="text-xs text-rtg-accent font-semibold">
                        Step 2 · Sandbox Checkout
                      </p>
                      <p className="text-sm font-semibold text-rtg-text mt-0.5">
                        {selectedSlot.dateLabel} · {selectedSlot.timeLabel}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] text-rtg-text-muted">Hold expires</p>
                      <p className="font-mono text-sm font-semibold text-rtg-warning tabular-nums">
                        {mins}:{secs}
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl border border-rtg-accent/35 bg-rtg-accent-soft/60 p-3 text-xs text-rtg-text leading-relaxed">
                    <strong>Sandbox payment environment:</strong> Confirming issues a QR ticket and
                    records balanced ledger entries. No real charge occurs.
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-rtg-text mb-1">
                      Lead guest full name
                    </label>
                    <input
                      type="text"
                      required
                      value={leadName}
                      onChange={(e) => setLeadName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-rtg-border text-sm focus:outline-none focus:border-rtg-accent"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-rtg-text mb-1">
                      Email for ticket log
                    </label>
                    <input
                      type="email"
                      required
                      value={leadEmail}
                      onChange={(e) => setLeadEmail(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-rtg-border text-sm focus:outline-none focus:border-rtg-accent"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-rtg-text mb-1">
                      Phone (optional)
                    </label>
                    <input
                      type="tel"
                      value={leadPhone}
                      onChange={(e) => setLeadPhone(e.target.value)}
                      placeholder="+971 50 000 0000"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-rtg-border text-sm focus:outline-none focus:border-rtg-accent"
                    />
                  </div>

                  <div className="border-t border-rtg-border pt-3 space-y-1 text-xs">
                    <div className="flex justify-between text-rtg-text-secondary">
                      <span>Package</span>
                      <span>{selectedPkg.name}</span>
                    </div>
                    <div className="flex justify-between text-rtg-text-secondary">
                      <span>Guests held</span>
                      <span className="font-mono tabular-nums">{activeHold.quantity}</span>
                    </div>
                    <div className="flex justify-between font-semibold text-sm text-rtg-text pt-2 border-t border-rtg-border">
                      <span>Total (Sandbox)</span>
                      <span className="font-mono tabular-nums">{formatAed(legacyTotalMinor)}</span>
                    </div>
                    <p className="text-[11px] text-rtg-text-muted text-right">
                      All taxes and fees included
                    </p>
                  </div>

                  <div className="flex gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleCancelHold}
                      className="py-2.5 px-4 rounded-full border border-rtg-border text-xs font-semibold text-rtg-text hover:bg-rtg-surface-muted"
                    >
                      Release hold
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="flex-1 py-2.5 px-4 rounded-full bg-rtg-primary text-white text-xs font-semibold hover:bg-rtg-primary-hover disabled:opacity-60"
                    >
                      {busy ? 'Confirming booking…' : 'Complete Sandbox Booking'}
                    </button>
                  </div>
                </form>
              )}

              {step === 'done' && (
                <div className="text-center py-3 space-y-4">
                  <p className="text-xs text-rtg-success font-semibold">
                    Sandbox Booking Confirmed
                  </p>
                  <h3 className="font-display text-3xl text-rtg-text">Your ticket is ready</h3>
                  <p className="text-xs text-rtg-text-secondary leading-relaxed">
                    A non-guessable QR ticket has been issued and both customer and supplier
                    notifications were logged.
                  </p>
                  {issuedTicket && (
                    <button
                      type="button"
                      onClick={() => setIssuedTicket({ ...issuedTicket })}
                      className="w-full py-2.5 px-4 rounded-full bg-rtg-primary text-white text-xs font-semibold hover:bg-rtg-primary-hover"
                    >
                      View QR Ticket
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onBack}
                    className="w-full py-2.5 px-4 rounded-full border border-rtg-border text-rtg-text text-xs font-semibold hover:bg-rtg-surface-muted"
                  >
                    Explore more experiences
                  </button>
                </div>
              )}

              {/* Trust Highlights at Bottom of Booking Card */}
              {step === 'select' && (
                <ul className="mt-5 pt-4 border-t border-rtg-border space-y-2.5 text-xs text-rtg-text-secondary">
                  <li className="flex items-start gap-2">
                    <Check
                      className="w-4 h-4 text-rtg-success shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>
                      <strong className="text-rtg-text">Cancellation terms:</strong>{' '}
                      {policyLabel(activePolicy)}
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check
                      className="w-4 h-4 text-rtg-success shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>
                      <strong className="text-rtg-text">Atomic capacity hold:</strong> Slots lock
                      cleanly in Firestore to prevent double booking (sandbox mode).
                    </span>
                  </li>
                </ul>
              )}
            </div>
          </aside>
        </div>

        {/* You Might Also Like */}
        {similarActivities.length > 0 && onSelectActivity && (
          <section className="mt-14 pt-10 border-t border-rtg-border">
            <h2 className="text-xl sm:text-2xl font-semibold text-rtg-text tracking-tight mb-6">
              You might also like
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {similarActivities.map((item) => {
                const saved = savedIds.includes(item.activityId);
                return (
                  <article
                    key={`rel-${item.activityId}`}
                    className="group flex flex-col rounded-xl bg-rtg-surface border border-rtg-border/80 overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_28px_rgba(15,23,42,0.08)]"
                  >
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-rtg-surface-subtle">
                      <button
                        type="button"
                        onClick={() => {
                          if (activeHold) {
                            releaseInventoryHold(activeHold).catch(() => undefined);
                            setActiveHold(null);
                          }
                          onSelectActivity(item);
                        }}
                        aria-label={`View ${item.title}`}
                        className="block w-full h-full"
                      >
                        <SafeImage
                          src={item.imageUrl}
                          alt={item.title}
                          fallbackLabel={item.title}
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                        />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSaved(item.activityId);
                        }}
                        aria-label={saved ? `Remove ${item.title} from saved` : `Save ${item.title}`}
                        aria-pressed={saved}
                        className={`absolute top-3 right-3 w-8 h-8 rounded-full flex items-center justify-center shadow-sm transition-colors ${
                          saved
                            ? 'bg-rtg-primary text-white hover:bg-rtg-primary-hover'
                            : 'bg-white/95 text-rtg-text hover:bg-white'
                        }`}
                      >
                        <Heart className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                          if (activeHold) {
                            releaseInventoryHold(activeHold).catch(() => undefined);
                            setActiveHold(null);
                          }
                          onSelectActivity(item);
                        }}
                      className="flex flex-col flex-1 text-left p-4"
                    >
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-rtg-text-muted mb-1">
                        <span>{item.destination}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.durationLabel}</span>
                      </div>
                      <h3 className="text-sm font-semibold text-rtg-text leading-snug line-clamp-2 group-hover:text-rtg-accent transition-colors mb-3">
                        {item.title}
                      </h3>
                      <div className="mt-auto pt-2.5 border-t border-rtg-border/70 flex items-baseline justify-between gap-2">
                        <span className="text-[11px] text-rtg-text-muted truncate">
                          {policyShortLabel(item.cancellationPolicy)}
                        </span>
                        <div className="text-right shrink-0">
                          <span className="text-xs text-rtg-text-muted whitespace-nowrap">
                            From{' '}
                            <strong className="text-sm font-semibold text-rtg-text tabular-nums">
                              {formatAedWhole(item.basePriceMinor)}
                            </strong>
                          </span>
                          <p className="text-[10px] text-rtg-text-muted">All taxes &amp; fees included</p>
                        </div>
                      </div>
                    </button>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* Customer Reviews Section */}
        <section
          id="reviews-section"
          className="mt-14 pt-10 border-t border-rtg-border scroll-mt-20"
        >
          <div className="flex items-center gap-2 mb-6">
            <h2 className="text-xl sm:text-2xl font-semibold text-rtg-text tracking-tight">
              Customer reviews
            </h2>
            <Info className="w-4 h-4 text-rtg-text-muted" aria-hidden="true" />
          </div>

          {reviews.length === 0 ? (
            <div className="rounded-2xl border border-rtg-border bg-rtg-surface p-8 text-center">
              <p className="text-sm font-semibold text-rtg-text mb-1">No guest reviews yet</p>
              <p className="text-xs text-rtg-text-secondary max-w-md mx-auto">
                Travelers with completed bookings can submit verified 1–5 star ratings and feedback
                directly from My Bookings.
              </p>
            </div>
          ) : (
            <div className="grid lg:grid-cols-12 gap-10 items-start">
              {/* Left Summary Column */}
              <div className="lg:col-span-4 rounded-2xl border border-rtg-border bg-rtg-surface p-6 space-y-5">
                <div>
                  <p className="text-xs font-medium text-rtg-text-muted mb-1">Overall rating</p>
                  <div className="flex items-baseline gap-2">
                    <span className="text-4xl font-bold text-rtg-text tabular-nums">
                      {avgRating}
                    </span>
                    <span className="text-sm text-rtg-text-muted">/5</span>
                  </div>
                  <div className="flex items-center gap-1 my-2 text-rtg-accent">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star key={i} className="w-5 h-5 fill-rtg-accent" aria-hidden="true" />
                    ))}
                  </div>
                  <p className="text-xs text-rtg-text-secondary tabular-nums">
                    Based on {reviews.length} verified {reviews.length === 1 ? 'review' : 'reviews'}
                  </p>
                </div>

                <div className="space-y-2 border-t border-rtg-border pt-4">
                  <p className="text-xs font-semibold text-rtg-text mb-2">Rating breakdown</p>
                  {ratingBreakdown.map((row) => {
                    const pct = reviews.length > 0 ? Math.round((row.count / reviews.length) * 100) : 0;
                    return (
                      <div key={row.stars} className="flex items-center gap-3 text-xs">
                        <span className="w-12 text-rtg-text-secondary tabular-nums">
                          {row.stars} star{row.stars === 1 ? '' : 's'}
                        </span>
                        <div className="flex-1 h-2 rounded-full bg-rtg-surface-subtle overflow-hidden">
                          <div
                            className="h-full rounded-full bg-rtg-primary"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="w-8 text-right font-mono text-[11px] text-rtg-text-muted tabular-nums">
                          {row.count}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right Search + Review List */}
              <div className="lg:col-span-8 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <label className="flex items-center gap-2 flex-1 rounded-full border border-rtg-border bg-rtg-surface px-4 py-2">
                    <Search className="w-4 h-4 text-rtg-text-muted shrink-0" aria-hidden="true" />
                    <span className="sr-only">Search reviews</span>
                    <input
                      type="text"
                      value={reviewSearch}
                      onChange={(e) => setReviewSearch(e.target.value)}
                      placeholder="Search reviews (e.g. guide, timing, photos)"
                      className="w-full text-xs text-rtg-text placeholder:text-rtg-text-muted bg-transparent focus:outline-none"
                    />
                  </label>
                  <select
                    value={reviewSort}
                    onChange={(e) => setReviewSort(e.target.value as typeof reviewSort)}
                    aria-label="Sort reviews"
                    className="px-3.5 py-2 rounded-full border border-rtg-border bg-rtg-surface text-xs font-medium text-rtg-text focus:outline-none cursor-pointer"
                  >
                    <option value="recent">Sort: Most recent</option>
                    <option value="highest">Sort: Highest rated</option>
                    <option value="lowest">Sort: Lowest rated</option>
                  </select>
                </div>

                {filteredReviews.length === 0 ? (
                  <p className="text-xs text-rtg-text-secondary py-6">
                    No reviews match “{reviewSearch}”.
                  </p>
                ) : (
                  <div className="divide-y divide-rtg-border rounded-2xl border border-rtg-border bg-rtg-surface px-6">
                    {filteredReviews.map((rev) => (
                      <article key={rev.reviewId} className="py-5 space-y-2.5">
                        <div className="flex items-center gap-1 text-rtg-accent">
                          {Array.from({ length: 5 }).map((_, i) => (
                            <Star
                              key={i}
                              className={`w-3.5 h-3.5 ${
                                i < Math.round(rev.rating)
                                  ? 'fill-rtg-accent'
                                  : 'text-rtg-border-strong'
                              }`}
                              aria-hidden="true"
                            />
                          ))}
                        </div>
                        <div className="flex items-center gap-2.5">
                          <span className="w-8 h-8 rounded-full bg-rtg-primary text-white text-xs font-semibold flex items-center justify-center shrink-0">
                            {rev.customerName.trim().charAt(0).toUpperCase() || 'G'}
                          </span>
                          <div>
                            <p className="text-xs font-semibold text-rtg-text">
                              {rev.customerName}
                            </p>
                            <p className="text-[11px] text-rtg-text-muted">
                              {formatTimestamp(rev.createdAt)} · Verified booking
                            </p>
                          </div>
                        </div>
                        <p className="text-xs text-rtg-text-secondary leading-relaxed">
                          {rev.comment}
                        </p>
                        {rev.supplierReply && (
                          <div className="rounded-xl bg-rtg-surface-muted border border-rtg-border px-3.5 py-2.5 text-[11px] text-rtg-text-secondary">
                            <span className="font-semibold text-rtg-text">Operator reply: </span>
                            {rev.supplierReply}
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Bottom Breadcrumb */}
        <div className="mt-12 pt-6 border-t border-rtg-border flex flex-wrap items-center gap-2 text-xs text-rtg-text-muted">
          <button
            type="button"
            onClick={() => (onFilterDestination ? onFilterDestination('All') : onBack())}
            className="hover:text-rtg-text transition-colors"
          >
            United Arab Emirates
          </button>
          <span aria-hidden="true">›</span>
          <button
            type="button"
            onClick={() =>
              onFilterDestination ? onFilterDestination(activity.destination) : onBack()
            }
            className="hover:text-rtg-text transition-colors"
          >
            {activity.destination}
          </button>
          <span aria-hidden="true">›</span>
          <span>{activity.category}</span>
          <span aria-hidden="true">›</span>
          <span className="text-rtg-text">{activity.title}</span>
        </div>
      </div>

      {/* Photo Gallery Lightbox Modal */}
      <Modal
        open={galleryOpen}
        onClose={() => setGalleryOpen(false)}
        title={activity.title}
        description={`Photo ${galleryIdx + 1} of ${images.length}`}
        maxWidthClass="max-w-4xl"
        footer={
          <div className="w-full flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setGalleryIdx((i) => (i - 1 + images.length) % images.length)}
                disabled={images.length <= 1}
                leftIcon={<ChevronLeft className="w-4 h-4" />}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setGalleryIdx((i) => (i + 1) % images.length)}
                disabled={images.length <= 1}
                rightIcon={<ChevronRight className="w-4 h-4" />}
              >
                Next
              </Button>
            </div>
            <Button variant="primary" size="sm" onClick={() => setGalleryOpen(false)}>
              Close
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="aspect-[16/10] w-full rounded-xl overflow-hidden bg-rtg-surface-subtle border border-rtg-border">
            <SafeImage
              src={images[galleryIdx]?.url || activity.imageUrl}
              alt={images[galleryIdx]?.caption || activity.title}
              fallbackLabel={activity.title}
              className="w-full h-full object-contain bg-black/5"
            />
          </div>
          {images[galleryIdx]?.caption && (
            <p className="text-xs text-rtg-text-secondary text-center">
              {images[galleryIdx].caption}
            </p>
          )}
          {images.length > 1 && (
            <div className="grid grid-cols-5 sm:grid-cols-8 gap-2">
              {images.map((img, i) => (
                <button
                  key={img.mediaId}
                  type="button"
                  onClick={() => setGalleryIdx(i)}
                  className={`aspect-[4/3] rounded-lg overflow-hidden border transition-all ${
                    i === galleryIdx
                      ? 'border-rtg-primary ring-2 ring-rtg-primary'
                      : 'border-rtg-border opacity-75 hover:opacity-100'
                  }`}
                >
                  <SafeImage
                    src={img.url}
                    alt={img.caption || activity.title}
                    fallbackLabel={activity.title}
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      </Modal>

      {issuedTicket && (
        <TicketModal
          ticket={issuedTicket.ticket}
          qrSignature={issuedTicket.qrSignature}
          onClose={() => setIssuedTicket(null)}
        />
      )}
    </div>
  );
}
