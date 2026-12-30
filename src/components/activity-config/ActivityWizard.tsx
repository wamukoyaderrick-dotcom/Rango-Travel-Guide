import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  MapPin,
  Plus,
  Save,
  Send,
  Trash2,
} from 'lucide-react';
import type {
  ActivityAddon,
  ActivityCategory,
  ActivityFaq,
  ActivityMediaItem,
  ActivityOption,
  ActivityRecord,
  CancellationPolicy,
  ConfirmationMethod,
  Emirate,
  InventoryResource,
  PricingModel,
  SeasonalWindow,
  SupplierRecord,
} from '../../types';
import {
  fetchActivityBundle,
  fetchSupplierResources,
  saveActivityConfiguration,
} from '../../lib/activityConfigService';
import {
  formatAed,
  formatBps,
  humanizeStatus,
  safeHttpUrl,
  WEEKDAY_SHORT,
} from '../../lib/format';
import {
  computeActivityCompletion,
  generateDepartureTimes,
} from '../../lib/inventoryEngine';
import { GENERATED_IMAGES } from '../../lib/seedData';
import { ActivityPreviewCard } from './ActivityPreviewCard';
import { MediaGalleryPanel } from './MediaGalleryPanel';
import { OptionsPricingPanel } from './OptionsPricingPanel';
import { SharedInventoryPanel } from './SharedInventoryPanel';
import { Alert, Button, StatusBadge } from '../ui';

const WIZARD_STEPS = [
  { id: 1, title: 'Basic Information', short: 'Basics' },
  { id: 2, title: 'Activity Description', short: 'Description' },
  { id: 3, title: 'Photos and Videos', short: 'Media' },
  { id: 4, title: 'Location and Meeting Point', short: 'Location' },
  { id: 5, title: 'Activity Options and Variations', short: 'Options' },
  { id: 6, title: 'Pricing and Commission', short: 'Pricing' },
  { id: 7, title: 'Availability and Scheduling', short: 'Schedule' },
  { id: 8, title: 'Capacity and Inventory', short: 'Inventory' },
  { id: 9, title: 'Booking Requirements', short: 'Requirements' },
  { id: 10, title: 'Cancellation Policy', short: 'Cancellation' },
  { id: 11, title: 'Additional Information', short: 'Additional' },
  { id: 12, title: 'Preview and Submit', short: 'Preview' },
];

const UAE_PRESET_COORDS = [
  { label: 'Umm Suqeim Harbour (Burj Al Arab)', lat: 25.1469, lng: 55.1972, address: 'Umm Suqeim Fishing Harbour 2, Jumeirah St, Dubai' },
  { label: 'Dubai Marina Pier 7', lat: 25.0766, lng: 55.1389, address: 'Pier 7 Promenade, Dubai Marina' },
  { label: 'Downtown Dubai Souk Al Bahar', lat: 25.1947, lng: 55.2762, address: 'Souk Al Bahar, Downtown Dubai' },
  { label: 'Al Marmoom Desert Gate', lat: 24.8551, lng: 55.6562, address: 'Al Marmoom Desert Conservation Reserve, Dubai' },
  { label: 'Sheikh Zayed Grand Mosque', lat: 24.4128, lng: 54.4749, address: 'Al Rawdah, Abu Dhabi' },
  { label: 'Jebel Jais Base Station', lat: 25.9571, lng: 56.1856, address: 'Jebel Jais Road, Ras Al Khaimah' },
];

interface ActivityWizardProps {
  supplier: SupplierRecord;
  existingActivity?: ActivityRecord | null;
  initialStep?: number;
  onExit: (savedActivity?: ActivityRecord) => void;
}

function linesToArray(text: string): string[] {
  return text
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
}

function arrayToLines(arr?: string[]): string {
  return (arr || []).join('\n');
}

export function ActivityWizard({
  supplier,
  existingActivity,
  initialStep = 1,
  onExit,
}: ActivityWizardProps) {
  const [step, setStep] = useState(initialStep);
  const [activityId, setActivityId] = useState<string | undefined>(existingActivity?.activityId);
  const [status, setStatus] = useState<ActivityRecord['status']>(existingActivity?.status || 'draft');
  const [revisionNumber, setRevisionNumber] = useState<number>(existingActivity?.revisionNumber || 0);

  // Step 1: Basic Info
  const [title, setTitle] = useState(existingActivity?.title || '');
  const [subtitle, setSubtitle] = useState(existingActivity?.subtitle || '');
  const [category, setCategory] = useState<ActivityCategory>(existingActivity?.category || 'Water');
  const [destination, setDestination] = useState<Emirate>(existingActivity?.destination || supplier.emirate);
  const [durationLabel, setDurationLabel] = useState(existingActivity?.durationLabel || '60 min');
  const [tagsText, setTagsText] = useState((existingActivity?.categoryConfig?.tags || []).join(', '));
  const [languagesText, setLanguagesText] = useState(
    (existingActivity?.categoryConfig?.languages || ['English', 'Arabic']).join(', '),
  );
  // Conditional Category Fields
  const [ridersPerVessel, setRidersPerVessel] = useState(
    String(existingActivity?.categoryConfig?.ridersPerVessel ?? 2),
  );
  const [swimRequirement, setSwimRequirement] = useState(
    existingActivity?.categoryConfig?.swimRequirement || 'Basic comfort in water (life jacket provided)',
  );
  const [safetyBriefingMin, setSafetyBriefingMin] = useState(
    String(existingActivity?.categoryConfig?.safetyBriefingMinutes ?? 10),
  );
  const [vesselName, setVesselName] = useState(existingActivity?.categoryConfig?.vesselName || '');
  const [vesselMaxPax, setVesselMaxPax] = useState(
    String(existingActivity?.categoryConfig?.vesselMaxPassengers ?? 24),
  );
  const [vehicleType, setVehicleType] = useState(
    existingActivity?.categoryConfig?.vehicleType || 'Toyota Land Cruiser 4x4',
  );
  const [seatsPerVehicle, setSeatsPerVehicle] = useState(
    String(existingActivity?.categoryConfig?.seatsPerVehicle ?? 6),
  );

  // Step 2: Description
  const [description, setDescription] = useState(existingActivity?.description || '');
  const [richDescription, setRichDescription] = useState(existingActivity?.richDescription || '');
  const [highlightsText, setHighlightsText] = useState(arrayToLines(existingActivity?.highlights));
  const [inclusionsText, setInclusionsText] = useState(arrayToLines(existingActivity?.inclusions));
  const [exclusionsText, setExclusionsText] = useState(arrayToLines(existingActivity?.exclusions));

  // Step 3: Media
  const [imageUrl, setImageUrl] = useState(existingActivity?.imageUrl || GENERATED_IMAGES.dhowCruise);
  const [media, setMedia] = useState<ActivityMediaItem[]>([]);

  // Step 4: Location
  const [meetingPoint, setMeetingPoint] = useState(existingActivity?.meetingPoint || '');
  const [address, setAddress] = useState(existingActivity?.location?.address || '');
  const [area, setArea] = useState(existingActivity?.location?.area || '');
  const [landmark, setLandmark] = useState(existingActivity?.location?.landmark || '');
  const [lat, setLat] = useState(
    existingActivity?.location?.lat != null ? String(existingActivity.location.lat) : '25.1469',
  );
  const [lng, setLng] = useState(
    existingActivity?.location?.lng != null ? String(existingActivity.location.lng) : '55.1972',
  );
  const [meetingInstructions, setMeetingInstructions] = useState(
    existingActivity?.location?.meetingInstructions || 'Arrive 15 minutes before departure with your QR ticket.',
  );
  const [pickupAvailable, setPickupAvailable] = useState(
    Boolean(existingActivity?.location?.pickupAvailable),
  );
  const [pickupZones, setPickupZones] = useState(existingActivity?.location?.pickupZones || '');
  const [parkingInfo, setParkingInfo] = useState(existingActivity?.location?.parkingInfo || '');

  // Step 5 & 8: Options & Shared Resources
  const [options, setOptions] = useState<ActivityOption[]>([]);
  const [resources, setResources] = useState<InventoryResource[]>([]);

  // Step 6: Pricing
  const [basePriceAed, setBasePriceAed] = useState(
    existingActivity?.basePriceMinor ? String(existingActivity.basePriceMinor / 100) : '500',
  );
  const [primaryPricingModel, setPrimaryPricingModel] = useState<PricingModel>(
    existingActivity?.primaryPricingModel || 'per_unit',
  );

  // Step 7: Scheduling
  const [operatingDays, setOperatingDays] = useState<number[]>(
    existingActivity?.scheduleConfig?.operatingDays || [0, 1, 2, 3, 4, 5, 6],
  );
  const [openTime, setOpenTime] = useState(existingActivity?.scheduleConfig?.openTime || '08:00');
  const [closeTime, setCloseTime] = useState(existingActivity?.scheduleConfig?.closeTime || '18:00');
  const [slotIntervalMin, setSlotIntervalMin] = useState(
    String(existingActivity?.scheduleConfig?.slotIntervalMinutes ?? 30),
  );
  const [cutoffMinutes, setCutoffMinutes] = useState(
    String(existingActivity?.scheduleConfig?.defaultBookingCutoffMinutes ?? 60),
  );
  const [advanceDays, setAdvanceDays] = useState(
    String(existingActivity?.scheduleConfig?.advanceBookingDays ?? 90),
  );
  const [blockedDatesText, setBlockedDatesText] = useState(
    (existingActivity?.scheduleConfig?.blockedDates || []).join(', '),
  );
  const [seasonalWindows, setSeasonalWindows] = useState<SeasonalWindow[]>(
    existingActivity?.scheduleConfig?.seasonalWindows || [],
  );

  // Step 9: Booking Requirements
  const [minAge, setMinAge] = useState(String(existingActivity?.bookingRequirements?.minAge ?? 16));
  const [maxAge, setMaxAge] = useState(String(existingActivity?.bookingRequirements?.maxAge ?? 65));
  const [minPax, setMinPax] = useState(String(existingActivity?.bookingRequirements?.minParticipants ?? 1));
  const [maxPax, setMaxPax] = useState(String(existingActivity?.bookingRequirements?.maxParticipants ?? 10));
  const [participantsPerUnit, setParticipantsPerUnit] = useState(
    String(existingActivity?.bookingRequirements?.participantsPerUnit ?? 2),
  );
  const [unitLabel, setUnitLabel] = useState(
    existingActivity?.bookingRequirements?.unitLabel || (category === 'Desert' ? '4x4 vehicle' : category === 'Water' ? 'jet ski' : 'guest'),
  );
  const [fitnessLevel, setFitnessLevel] = useState<'easy' | 'moderate' | 'challenging'>(
    existingActivity?.bookingRequirements?.fitnessLevel || 'moderate',
  );
  const [licenseRequired, setLicenseRequired] = useState(
    Boolean(existingActivity?.bookingRequirements?.licenseRequired),
  );
  const [idRequired, setIdRequired] = useState(
    existingActivity?.bookingRequirements?.idRequired ?? true,
  );
  const [waiverRequired, setWaiverRequired] = useState(
    existingActivity?.bookingRequirements?.waiverRequired ?? true,
  );
  const [dressCode, setDressCode] = useState(existingActivity?.bookingRequirements?.dressCode || '');
  const [healthRestrictions, setHealthRestrictions] = useState(
    existingActivity?.bookingRequirements?.healthRestrictions || '',
  );
  const [accessibilityNotes, setAccessibilityNotes] = useState(
    existingActivity?.bookingRequirements?.accessibilityNotes || '',
  );
  const [confirmationMethod, setConfirmationMethod] = useState<ConfirmationMethod>(
    existingActivity?.bookingRequirements?.confirmationMethod || 'instant',
  );
  const [customQuestionsText, setCustomQuestionsText] = useState(
    arrayToLines(existingActivity?.bookingRequirements?.customQuestions),
  );

  // Step 10: Cancellation Policy
  const [policyType, setPolicyType] = useState<CancellationPolicy>(
    existingActivity?.cancellationPolicy || 'flexible_24h',
  );
  const [customHoursBefore, setCustomHoursBefore] = useState(
    String(existingActivity?.cancellationConfig?.customHoursBefore ?? 24),
  );
  const [refundPctBefore, setRefundPctBefore] = useState(
    String(existingActivity?.cancellationConfig?.refundPctBeforeCutoff ?? 100),
  );
  const [refundPctAfter, setRefundPctAfter] = useState(
    String(existingActivity?.cancellationConfig?.refundPctAfterCutoff ?? 0),
  );
  const [weatherPolicy, setWeatherPolicy] = useState(
    existingActivity?.cancellationConfig?.weatherPolicy ||
      'Full refund or free reschedule if weather or marine authorities suspend operations.',
  );
  const [rescheduleAllowed, setRescheduleAllowed] = useState(
    existingActivity?.cancellationConfig?.rescheduleAllowed ?? true,
  );
  const [rescheduleHoursBefore, setRescheduleHoursBefore] = useState(
    String(existingActivity?.cancellationConfig?.rescheduleHoursBefore ?? 12),
  );
  const [noShowPolicy, setNoShowPolicy] = useState(
    existingActivity?.cancellationConfig?.noShowPolicy || 'No refund for missed departures.',
  );
  const [cancelSummary, setCancelSummary] = useState(
    existingActivity?.cancellationConfig?.summary ||
      'Free cancellation up to 24 hours before departure time (Asia/Dubai).',
  );

  // Step 11: Additional Info, FAQs & Add-ons
  const [whatToBringText, setWhatToBringText] = useState(
    arrayToLines(existingActivity?.additionalInfo?.whatToBring),
  );
  const [notSuitableText, setNotSuitableText] = useState(
    arrayToLines(existingActivity?.additionalInfo?.notSuitableFor),
  );
  const [knowBeforeText, setKnowBeforeText] = useState(
    arrayToLines(existingActivity?.additionalInfo?.knowBeforeYouGo),
  );
  const [safetyGuidelines, setSafetyGuidelines] = useState(
    existingActivity?.additionalInfo?.safetyGuidelines || '',
  );
  const [insuranceIncluded, setInsuranceIncluded] = useState(
    existingActivity?.additionalInfo?.insuranceIncluded ?? true,
  );
  const [emergencyContact, setEmergencyContact] = useState(
    existingActivity?.additionalInfo?.emergencyContact || supplier.contactPhone || '',
  );
  const [faqs, setFaqs] = useState<ActivityFaq[]>(existingActivity?.additionalInfo?.faqs || []);
  const [addons, setAddons] = useState<ActivityAddon[]>(existingActivity?.additionalInfo?.addons || []);

  // UI state
  const [saving, setSaving] = useState(false);
  const [autoSaveLabel, setAutoSaveLabel] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const hydratedRef = useRef(false);

  // Load existing options, media, and supplier shared resources
  useEffect(() => {
    let active = true;
    fetchSupplierResources(supplier.ownerUid)
      .then((res) => {
        if (active) setResources(res);
      })
      .catch(() => undefined);

    if (existingActivity?.activityId) {
      fetchActivityBundle(existingActivity.activityId)
        .then((bundle) => {
          if (!active) return;
          setOptions(bundle.options);
          setMedia(bundle.media);
        })
        .catch(() => undefined);
    }
    const timer = window.setTimeout(() => {
      hydratedRef.current = true;
    }, 600);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [existingActivity?.activityId, supplier.ownerUid]);

  const draftSnapshot = useMemo<Partial<ActivityRecord>>(() => {
    const parsedLat = Number(lat);
    const parsedLng = Number(lng);
    return {
      activityId,
      supplierId: supplier.supplierId,
      supplierOwnerUid: supplier.ownerUid,
      supplierName: supplier.businessName,
      title: title.trim() || 'Untitled Draft Activity',
      subtitle: subtitle.trim(),
      description: description.trim(),
      richDescription: richDescription.trim(),
      highlights: linesToArray(highlightsText),
      inclusions: linesToArray(inclusionsText),
      exclusions: linesToArray(exclusionsText),
      destination,
      category,
      durationLabel: durationLabel.trim() || '60 min',
      meetingPoint: meetingPoint.trim() || address.trim(),
      cancellationPolicy: policyType,
      basePriceMinor: Math.max(0, Math.round(Number(basePriceAed || 0) * 100)),
      currency: 'AED',
      imageUrl,
      timezone: 'Asia/Dubai',
      status,
      primaryPricingModel,
      commissionBps: supplier.commissionBps,
      revisionNumber,
      featuredResourceIds: resources.map((r) => r.resourceId).slice(0, 10),
      location: {
        address: address.trim(),
        area: area.trim(),
        landmark: landmark.trim(),
        emirate: destination,
        lat: Number.isFinite(parsedLat) ? parsedLat : null,
        lng: Number.isFinite(parsedLng) ? parsedLng : null,
        meetingInstructions: meetingInstructions.trim(),
        pickupAvailable,
        pickupZones: pickupZones.trim(),
        parkingInfo: parkingInfo.trim(),
        googleMapsUrl:
          Number.isFinite(parsedLat) && Number.isFinite(parsedLng)
            ? `https://maps.google.com/?q=${parsedLat},${parsedLng}`
            : undefined,
      },
      scheduleConfig: {
        operatingDays,
        openTime,
        closeTime,
        slotIntervalMinutes: Math.max(15, Number(slotIntervalMin) || 30),
        defaultBookingCutoffMinutes: Math.max(0, Number(cutoffMinutes) || 60),
        advanceBookingDays: Math.max(1, Number(advanceDays) || 90),
        blockedDates: blockedDatesText
          .split(',')
          .map((s) => s.trim())
          .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s)),
        blockedSlots: existingActivity?.scheduleConfig?.blockedSlots || [],
        seasonalWindows,
      },
      bookingRequirements: {
        minAge: Number(minAge) || 0,
        maxAge: Number(maxAge) || undefined,
        minParticipants: Math.max(1, Number(minPax) || 1),
        maxParticipants: Math.max(1, Number(maxPax) || 10),
        participantsPerUnit: Math.max(1, Number(participantsPerUnit) || 1),
        unitLabel: unitLabel.trim() || 'unit',
        fitnessLevel,
        licenseRequired,
        idRequired,
        waiverRequired,
        dressCode: dressCode.trim(),
        healthRestrictions: healthRestrictions.trim(),
        accessibilityNotes: accessibilityNotes.trim(),
        confirmationMethod,
        bookingCutoffHours: Math.max(0, Math.round((Number(cutoffMinutes) || 60) / 60)),
        customQuestions: linesToArray(customQuestionsText),
      },
      cancellationConfig: {
        policyType,
        customHoursBefore: Math.max(0, Number(customHoursBefore) || 24),
        refundPctBeforeCutoff: Math.max(0, Math.min(100, Number(refundPctBefore) || 0)),
        refundPctAfterCutoff: Math.max(0, Math.min(100, Number(refundPctAfter) || 0)),
        weatherPolicy: weatherPolicy.trim(),
        rescheduleAllowed,
        rescheduleHoursBefore: Math.max(0, Number(rescheduleHoursBefore) || 0),
        noShowPolicy: noShowPolicy.trim(),
        summary: cancelSummary.trim(),
      },
      additionalInfo: {
        whatToBring: linesToArray(whatToBringText),
        notSuitableFor: linesToArray(notSuitableText),
        knowBeforeYouGo: linesToArray(knowBeforeText),
        safetyGuidelines: safetyGuidelines.trim(),
        insuranceIncluded,
        emergencyContact: emergencyContact.trim(),
        faqs: faqs.filter((f) => f.question.trim() && f.answer.trim()),
        addons: addons.filter((a) => a.name.trim()),
      },
      categoryConfig: {
        ridersPerVessel: Number(ridersPerVessel) || 2,
        swimRequirement,
        safetyBriefingMinutes: Number(safetyBriefingMin) || 10,
        lifeJacketsIncluded: true,
        vesselName,
        vesselMaxPassengers: Number(vesselMaxPax) || 24,
        vehicleType,
        seatsPerVehicle: Number(seatsPerVehicle) || 6,
        languages: languagesText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        tags: tagsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      },
    };
  }, [
    activityId,
    supplier,
    title,
    subtitle,
    description,
    richDescription,
    highlightsText,
    inclusionsText,
    exclusionsText,
    destination,
    category,
    durationLabel,
    meetingPoint,
    address,
    area,
    landmark,
    lat,
    lng,
    meetingInstructions,
    pickupAvailable,
    pickupZones,
    parkingInfo,
    policyType,
    basePriceAed,
    primaryPricingModel,
    imageUrl,
    status,
    revisionNumber,
    resources,
    operatingDays,
    openTime,
    closeTime,
    slotIntervalMin,
    cutoffMinutes,
    advanceDays,
    blockedDatesText,
    seasonalWindows,
    minAge,
    maxAge,
    minPax,
    maxPax,
    participantsPerUnit,
    unitLabel,
    fitnessLevel,
    licenseRequired,
    idRequired,
    waiverRequired,
    dressCode,
    healthRestrictions,
    accessibilityNotes,
    confirmationMethod,
    customQuestionsText,
    customHoursBefore,
    refundPctBefore,
    refundPctAfter,
    weatherPolicy,
    rescheduleAllowed,
    rescheduleHoursBefore,
    noShowPolicy,
    cancelSummary,
    whatToBringText,
    notSuitableText,
    knowBeforeText,
    safetyGuidelines,
    insuranceIncluded,
    emergencyContact,
    faqs,
    addons,
    ridersPerVessel,
    swimRequirement,
    safetyBriefingMin,
    vesselName,
    vesselMaxPax,
    vehicleType,
    seatsPerVehicle,
    languagesText,
    tagsText,
    existingActivity?.scheduleConfig?.blockedSlots,
  ]);

  const completion = useMemo(
    () =>
      computeActivityCompletion({
        activity: draftSnapshot,
        optionsCount: options.length,
        mediaCount: media.length,
        resourcesCount: resources.length,
      }),
    [draftSnapshot, options.length, media.length, resources.length],
  );

  const persistDraft = useCallback(
    async (opts?: {
      nextStatus?: ActivityRecord['status'];
      silent?: boolean;
      revisionAction?: 'draft_saved' | 'submitted' | 'resubmitted';
    }): Promise<ActivityRecord | null> => {
      if (!title.trim() && opts?.silent) return null;
      if (!opts?.silent) {
        setSaving(true);
        setError('');
        setNotice('');
      }
      try {
        const saved = await saveActivityConfiguration({
          supplier,
          activity: draftSnapshot,
          status: opts?.nextStatus || status,
          revisionAction: opts?.revisionAction,
          optionsCount: options.length,
          mediaCount: media.length,
          resourcesCount: resources.length,
        });
        setActivityId(saved.activityId);
        setStatus(saved.status);
        setRevisionNumber(saved.revisionNumber || 1);
        setAutoSaveLabel(
          `Saved ${new Date().toLocaleTimeString('en-AE', { hour: '2-digit', minute: '2-digit' })}`,
        );
        if (!opts?.silent) {
          setNotice(
            opts?.nextStatus === 'pending_approval'
              ? 'Submitted for Admin approval! You will be notified in Alerts once reviewed.'
              : 'Draft saved to database.',
          );
        }
        return saved;
      } catch (err) {
        if (!opts?.silent) {
          setError(err instanceof Error ? err.message : 'Could not save activity.');
        }
        return null;
      } finally {
        if (!opts?.silent) setSaving(false);
      }
    },
    [supplier, draftSnapshot, status, title, options.length, media.length, resources.length],
  );

  // Debounced auto-save when editing an existing draft (never spam writes on keystrokes!)
  useEffect(() => {
    if (!hydratedRef.current || !activityId || title.trim().length < 3) return;
    if (status !== 'draft' && status !== 'changes_requested') return;
    const timer = window.setTimeout(() => {
      persistDraft({ silent: true });
    }, 3500);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, subtitle, description, basePriceAed, meetingPoint, address, category, destination]);

  const handleSaveAndContinue = async () => {
    setError('');
    if (step === 1 && title.trim().length < 3) {
      setError('Enter an activity title (at least 3 characters) before continuing.');
      return;
    }
    const saved = await persistDraft({
      revisionAction: activityId ? undefined : 'draft_saved',
    });
    if (saved) {
      setStep((s) => Math.min(12, s + 1));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSubmitForApproval = async () => {
    setError('');
    const missing: string[] = [];
    if (title.trim().length < 3) missing.push('Activity title (Step 1)');
    if (description.trim().length < 15) missing.push('Activity description (Step 2)');
    if (!meetingPoint.trim() && !address.trim()) missing.push('Meeting point/address (Step 4)');
    if (Number(basePriceAed) <= 0) missing.push('Positive AED price (Step 6)');
    if (missing.length > 0) {
      setError(`Complete required fields before submitting: ${missing.join(', ')}.`);
      return;
    }
    const saved = await persistDraft({
      nextStatus: 'pending_approval',
      revisionAction: status === 'changes_requested' ? 'resubmitted' : 'submitted',
    });
    if (saved) {
      onExit(saved);
    }
  };

  const ensureSavedBeforeChild = async () => {
    if (!activityId) {
      await persistDraft({ silent: true, revisionAction: 'draft_saved' });
    }
  };

  const generatedTimes = useMemo(
    () => generateDepartureTimes(openTime, closeTime, Number(slotIntervalMin) || 30, 60),
    [openTime, closeTime, slotIntervalMin],
  );

  const commBps = supplier.commissionBps ?? 2500;
  const priceExampleMinor = Math.max(0, Math.round(Number(basePriceAed || 500) * 100));
  const feeExampleMinor = Math.round((priceExampleMinor * commBps) / 10_000);
  const netExampleMinor = Math.max(0, priceExampleMinor - feeExampleMinor);

  const parsedLat = Number(lat);
  const parsedLng = Number(lng);
  const hasCoords = Number.isFinite(parsedLat) && Number.isFinite(parsedLng) && Math.abs(parsedLat) <= 90 && Math.abs(parsedLng) <= 180;
  const osmEmbedUrl = hasCoords
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${parsedLng - 0.025}%2C${parsedLat - 0.018}%2C${parsedLng + 0.025}%2C${parsedLat + 0.018}&layer=mapnik&marker=${parsedLat}%2C${parsedLng}`
    : '';

  return (
    <div className="space-y-6">
      {/* Header & Progress */}
      <div className="bg-rtg-surface border border-rtg-border rounded-[6px] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => onExit()}
              className="inline-flex items-center gap-1.5 text-xs text-rtg-text-secondary hover:text-rtg-text mb-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Back to Activities
            </button>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-3xl text-rtg-text leading-tight">
                {existingActivity ? `Configure: ${title || existingActivity.title}` : 'New Activity Configuration Wizard'}
              </h1>
              <StatusBadge status={status} />
            </div>
            <p className="text-xs text-rtg-text-muted mt-1">
              Step {step} of 12 · Revision #{revisionNumber}
              {autoSaveLabel ? ` · ${autoSaveLabel}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <Button
              variant="secondary"
              size="sm"
              loading={saving}
              leftIcon={<Save className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={() => persistDraft({ revisionAction: 'draft_saved' })}
            >
              Save as Draft
            </Button>
            <div className="text-right">
              <p className="font-mono text-sm font-semibold text-rtg-text tabular-nums">
                {completion.pct}%
              </p>
              <p className="text-[10px] text-rtg-text-muted">complete</p>
            </div>
          </div>
        </div>
        <div
          role="progressbar"
          aria-valuenow={completion.pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Activity configuration completion"
          className="h-2 w-full bg-rtg-surface-subtle rounded-full overflow-hidden"
        >
          <div
            className="h-full bg-rtg-accent rounded-full transition-all duration-300"
            style={{ width: `${completion.pct}%` }}
          />
        </div>
      </div>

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

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Step Navigation */}
        <aside
          aria-label="Configuration steps"
          className="lg:col-span-3 bg-rtg-surface border border-rtg-border rounded-[6px] p-2.5"
        >
          <nav className="flex lg:flex-col gap-1 overflow-x-auto rtg-scroll-x pb-1 lg:pb-0">
            {WIZARD_STEPS.map((s) => {
              const active = step === s.id;
              const done = completion.completedSteps.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-current={active ? 'step' : undefined}
                  onClick={async () => {
                    if ((s.id === 3 || s.id === 5) && !activityId && title.trim().length >= 3) {
                      await ensureSavedBeforeChild();
                    }
                    setStep(s.id);
                  }}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-[6px] text-left text-xs whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-rtg-primary text-white font-medium'
                      : 'text-rtg-text-secondary hover:bg-rtg-surface-muted hover:text-rtg-text'
                  }`}
                >
                  <span className="truncate">
                    <span className="font-mono tabular-nums mr-1.5 opacity-75">{String(s.id).padStart(2, '0')}</span>
                    <span className="hidden lg:inline">{s.title}</span>
                    <span className="lg:hidden">{s.short}</span>
                  </span>
                  {done && (
                    <Check
                      className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#e5dfd3]' : 'text-rtg-success'}`}
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Active Step Content */}
        <div className="lg:col-span-9 bg-rtg-surface border border-rtg-border rounded-[6px] p-5 sm:p-6 space-y-6">
          <div className="border-b border-rtg-border pb-3">
            <p className="text-[11px] font-medium text-rtg-accent">
              Step {step} of 12
            </p>
            <h2 className="font-display text-3xl text-rtg-text">
              {WIZARD_STEPS[step - 1].title}
            </h2>
          </div>

          {step === 1 && (
            <div className="space-y-4">
              <div className="grid md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-[#1e293b] mb-1">Activity Title *</label>
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Jet Ski Tour Dubai"
                    className="w-full px-3 py-2 border border-[#e5dfd3] text-sm"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-[#1e293b] mb-1">Short Subtitle</label>
                  <input
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                    placeholder="Guided coastal ride past Burj Al Arab & Atlantis The Palm"
                    className="w-full px-3 py-2 border border-[#e5dfd3] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1e293b] mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ActivityCategory)}
                    className="w-full px-3 py-2 border border-[#e5dfd3] text-sm bg-white"
                  >
                    <option value="Water">Water &amp; Marine</option>
                    <option value="Desert">Desert</option>
                    <option value="Architecture">Architecture</option>
                    <option value="Culture">Culture</option>
                    <option value="Mountains">Mountains</option>
                    <option value="Private">Private</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1e293b] mb-1">Emirate / Destination</label>
                  <select
                    value={destination}
                    onChange={(e) => setDestination(e.target.value as Emirate)}
                    className="w-full px-3 py-2 border border-[#e5dfd3] text-sm bg-white"
                  >
                    <option value="Dubai">Dubai</option>
                    <option value="Abu Dhabi">Abu Dhabi</option>
                    <option value="Ras Al Khaimah">Ras Al Khaimah</option>
                    <option value="Sharjah">Sharjah</option>
                    <option value="Fujairah">Fujairah</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1e293b] mb-1">Typical Duration Label</label>
                  <input
                    value={durationLabel}
                    onChange={(e) => setDurationLabel(e.target.value)}
                    placeholder="30–60 min"
                    className="w-full px-3 py-2 border border-[#e5dfd3] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1e293b] mb-1">Languages (comma-separated)</label>
                  <input
                    value={languagesText}
                    onChange={(e) => setLanguagesText(e.target.value)}
                    placeholder="English, Arabic"
                    className="w-full px-3 py-2 border border-[#e5dfd3] text-sm"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-[#1e293b] mb-1">Search Tags (comma-separated)</label>
                  <input
                    value={tagsText}
                    onChange={(e) => setTagsText(e.target.value)}
                    placeholder="jet-ski, burj-al-arab, watersports"
                    className="w-full px-3 py-2 border border-[#e5dfd3] text-sm"
                  />
                </div>
              </div>

              {/* Conditional category-specific fields */}
              {category === 'Water' && (
                <div className="bg-[#f7f5f0] border border-[#e5dfd3] p-4 grid sm:grid-cols-3 gap-3">
                  <p className="sm:col-span-3 text-xs font-semibold text-[#1e293b]">
                    Water / Jet Ski Details
                  </p>
                  <div>
                    <label className="block text-[11px] text-[#555e6b] mb-1">Riders per vessel/ski</label>
                    <input type="number" min="1" max="50" value={ridersPerVessel} onChange={(e) => setRidersPerVessel(e.target.value)} className="w-full px-2.5 py-1.5 bg-white border border-[#e5dfd3] font-mono text-xs" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#555e6b] mb-1">Safety briefing (min)</label>
                    <input type="number" min="0" max="60" value={safetyBriefingMin} onChange={(e) => setSafetyBriefingMin(e.target.value)} className="w-full px-2.5 py-1.5 bg-white border border-[#e5dfd3] font-mono text-xs" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#555e6b] mb-1">Swim requirement</label>
                    <input value={swimRequirement} onChange={(e) => setSwimRequirement(e.target.value)} className="w-full px-2.5 py-1.5 bg-white border border-[#e5dfd3] text-xs" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#555e6b] mb-1">Boat/vessel name (if applicable)</label>
                    <input value={vesselName} onChange={(e) => setVesselName(e.target.value)} placeholder="Optional" className="w-full px-2.5 py-1.5 bg-white border border-[#e5dfd3] text-xs" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#555e6b] mb-1">Vessel max passengers</label>
                    <input type="number" min="1" value={vesselMaxPax} onChange={(e) => setVesselMaxPax(e.target.value)} className="w-full px-2.5 py-1.5 bg-white border border-[#e5dfd3] font-mono text-xs" />
                  </div>
                </div>
              )}

              {category === 'Desert' && (
                <div className="bg-[#f7f5f0] border border-[#e5dfd3] p-4 grid sm:grid-cols-2 gap-3">
                  <p className="sm:col-span-2 text-xs font-semibold text-[#1e293b]">
                    Desert / Vehicle Details
                  </p>
                  <div>
                    <label className="block text-[11px] text-[#555e6b] mb-1">Vehicle type</label>
                    <input value={vehicleType} onChange={(e) => setVehicleType(e.target.value)} className="w-full px-2.5 py-1.5 bg-white border border-[#e5dfd3] text-xs" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#555e6b] mb-1">Seats per vehicle</label>
                    <input type="number" min="1" max="20" value={seatsPerVehicle} onChange={(e) => setSeatsPerVehicle(e.target.value)} className="w-full px-2.5 py-1.5 bg-white border border-[#e5dfd3] font-mono text-xs" />
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#1e293b] mb-1">Overview Description *</label>
                <textarea rows={4} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe the experience clearly for travelers..." className="w-full px-3 py-2 border border-[#e5dfd3] text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1e293b] mb-1">Full Itinerary / Rich Details</label>
                <textarea rows={4} value={richDescription} onChange={(e) => setRichDescription(e.target.value)} placeholder="Use separate paragraphs for route stops, timing, and what guests will experience." className="w-full px-3 py-2 border border-[#e5dfd3] text-sm" />
              </div>
              <div className="grid md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#1e293b] mb-1">Highlights (one per line)</label>
                  <textarea rows={5} value={highlightsText} onChange={(e) => setHighlightsText(e.target.value)} placeholder={'Photo stop at Burj Al Arab\nModern Yamaha VX fleet\nInstructor escort'} className="w-full px-3 py-2 border border-[#e5dfd3] text-xs" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#166534] mb-1">Inclusions (one per line)</label>
                  <textarea rows={5} value={inclusionsText} onChange={(e) => setInclusionsText(e.target.value)} placeholder={'Life jackets\nSafety briefing\nComplimentary photos'} className="w-full px-3 py-2 border border-[#e5dfd3] text-xs" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#b91c1c] mb-1">Exclusions (one per line)</label>
                  <textarea rows={5} value={exclusionsText} onChange={(e) => setExclusionsText(e.target.value)} placeholder={'Hotel pickup (add-on)\nSwimwear & towels'} className="w-full px-3 py-2 border border-[#e5dfd3] text-xs" />
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            activityId ? (
              <MediaGalleryPanel
                activity={{
                  activityId,
                  supplierId: supplier.supplierId,
                  supplierOwnerUid: supplier.ownerUid,
                }}
                media={media}
                onChange={setMedia}
                onFeaturedUrlChange={setImageUrl}
              />
            ) : (
              <div className="bg-[#f7f5f0] border border-[#e5dfd3] p-6 text-center space-y-3">
                <p className="text-xs text-[#555e6b]">
                  Save a draft record first so uploaded images and videos attach cleanly to this activity.
                </p>
                <button
                  type="button"
                  onClick={() => persistDraft({ revisionAction: 'draft_saved' })}
                  className="px-5 py-2 bg-[#1e293b] text-white text-xs font-medium"
                >
                  Create Draft &amp; Enable Media Upload
                </button>
              </div>
            )
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-1.5">
                {UAE_PRESET_COORDS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      setAddress(p.address);
                      setMeetingPoint(p.label);
                      setLat(String(p.lat));
                      setLng(String(p.lng));
                    }}
                    className="px-2.5 py-1 border border-[#e5dfd3] text-[11px] text-[#555e6b] hover:border-[#8b6d43] hover:text-[#1e293b]"
                  >
                    <MapPin className="w-3 h-3 inline mr-1 text-[#8b6d43]" />
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="grid md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#1e293b] mb-1">Meeting Point Label *</label>
                  <input value={meetingPoint} onChange={(e) => setMeetingPoint(e.target.value)} placeholder="Umm Suqeim Fishing Harbour 2, Dock C" className="w-full px-3 py-2 border border-[#e5dfd3] text-xs" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1e293b] mb-1">Full Street Address *</label>
                  <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Jumeirah St, Umm Suqeim, Dubai" className="w-full px-3 py-2 border border-[#e5dfd3] text-xs" />
                </div>
                <div>
                  <label className="block text-xs text-[#555e6b] mb-1">Area / District</label>
                  <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="Jumeirah / Dubai Marina" className="w-full px-3 py-2 border border-[#e5dfd3] text-xs" />
                </div>
                <div>
                  <label className="block text-xs text-[#555e6b] mb-1">Nearby Landmark</label>
                  <input value={landmark} onChange={(e) => setLandmark(e.target.value)} placeholder="Burj Al Arab" className="w-full px-3 py-2 border border-[#e5dfd3] text-xs" />
                </div>
                <div>
                  <label className="block text-xs text-[#555e6b] mb-1">Latitude</label>
                  <input type="number" step="0.0001" value={lat} onChange={(e) => setLat(e.target.value)} className="w-full px-3 py-2 border border-[#e5dfd3] font-mono text-xs" />
                </div>
                <div>
                  <label className="block text-xs text-[#555e6b] mb-1">Longitude</label>
                  <input type="number" step="0.0001" value={lng} onChange={(e) => setLng(e.target.value)} className="w-full px-3 py-2 border border-[#e5dfd3] font-mono text-xs" />
                </div>
              </div>
              {hasCoords && (
                <div className="space-y-2">
                  <div className="aspect-[16/7] w-full border border-[#e5dfd3] bg-[#efeae0] overflow-hidden">
                    <iframe
                      title="Location map preview"
                      src={osmEmbedUrl}
                      className="w-full h-full"
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#555e6b]">
                    <span className="font-mono">
                      Coordinates: {parsedLat.toFixed(4)}, {parsedLng.toFixed(4)}
                    </span>
                    <a
                      href={safeHttpUrl(`https://maps.google.com/?q=${parsedLat},${parsedLng}`)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[#8b6d43] underline"
                    >
                      Open in Google Maps
                    </a>
                  </div>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-[#1e293b] mb-1">Arrival &amp; Meeting Instructions</label>
                <textarea rows={2} value={meetingInstructions} onChange={(e) => setMeetingInstructions(e.target.value)} className="w-full px-3 py-2 border border-[#e5dfd3] text-xs" />
              </div>
              <div className="grid md:grid-cols-2 gap-4 pt-1">
                <label className="flex items-center gap-2 text-xs text-[#1e293b]">
                  <input type="checkbox" checked={pickupAvailable} onChange={(e) => setPickupAvailable(e.target.checked)} />
                  Hotel pickup available
                </label>
                <input value={parkingInfo} onChange={(e) => setParkingInfo(e.target.value)} placeholder="Parking information (optional)" className="px-3 py-2 border border-[#e5dfd3] text-xs" />
                {pickupAvailable && (
                  <input value={pickupZones} onChange={(e) => setPickupZones(e.target.value)} placeholder="Pickup zones (e.g., Marina, JBR, Downtown)" className="md:col-span-2 px-3 py-2 border border-[#e5dfd3] text-xs" />
                )}
              </div>
            </div>
          )}

          {step === 5 && (
            activityId ? (
              <OptionsPricingPanel
                activity={{
                  activityId,
                  supplierId: supplier.supplierId,
                  supplierOwnerUid: supplier.ownerUid,
                  commissionBps: commBps,
                }}
                options={options}
                resources={resources}
                unitLabel={unitLabel}
                onChange={setOptions}
              />
            ) : (
              <div className="bg-[#f7f5f0] border border-[#e5dfd3] p-6 text-center space-y-3">
                <p className="text-xs text-[#555e6b]">
                  Save your activity draft first to add multiple bookable options (30 min, 45 min, 60 min, etc.).
                </p>
                <button
                  type="button"
                  onClick={() => persistDraft({ revisionAction: 'draft_saved' })}
                  className="px-5 py-2 bg-[#1e293b] text-white text-xs font-medium"
                >
                  Create Draft &amp; Configure Options
                </button>
              </div>
            )
          )}

          {step === 6 && (
            <div className="space-y-5">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#1e293b] mb-1">
                    Starting Selling Price (AED · all taxes &amp; fees included) *
                  </label>
                  <input type="number" min="1" value={basePriceAed} onChange={(e) => setBasePriceAed(e.target.value)} className="w-full px-3 py-2 border border-[#e5dfd3] font-mono text-sm font-semibold" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1e293b] mb-1">Default Pricing Model</label>
                  <select value={primaryPricingModel} onChange={(e) => setPrimaryPricingModel(e.target.value as PricingModel)} className="w-full px-3 py-2 border border-[#e5dfd3] text-sm bg-white">
                    <option value="per_unit">Per {unitLabel}</option>
                    <option value="per_person">Per person</option>
                    <option value="per_group">Per private group</option>
                    <option value="tiered">Tiered rate</option>
                  </select>
                </div>
              </div>

              <div className="bg-[#f7f5f0] border border-[#e5dfd3] p-5 space-y-3">
                <p className="text-xs font-semibold text-[#1e293b]">
                  Platform Commission Snapshot (Controlled by Admin — Read-Only)
                </p>
                <div className="grid sm:grid-cols-4 gap-3 text-xs">
                  <div className="bg-white border border-[#e5dfd3] p-3">
                    <p className="text-[11px] text-[#555e6b]">Customer Price (incl. taxes &amp; fees)</p>
                    <p className="font-mono text-lg font-semibold text-[#1e293b]">{formatAed(priceExampleMinor)}</p>
                  </div>
                  <div className="bg-white border border-[#e5dfd3] p-3">
                    <p className="text-[11px] text-[#555e6b]">Rango Commission</p>
                    <p className="font-mono text-lg font-semibold text-[#1e293b]">{formatBps(commBps)}</p>
                  </div>
                  <div className="bg-white border border-[#e5dfd3] p-3">
                    <p className="text-[11px] text-[#555e6b]">Platform Earnings</p>
                    <p className="font-mono text-lg font-semibold text-[#b45309]">{formatAed(feeExampleMinor)}</p>
                  </div>
                  <div className="bg-white border border-[#e5dfd3] p-3">
                    <p className="text-[11px] text-[#555e6b]">Supplier Net Earnings</p>
                    <p className="font-mono text-lg font-semibold text-[#166534]">{formatAed(netExampleMinor)}</p>
                  </div>
                </div>
                <p className="text-[11px] text-[#555e6b]">
                  Changing selling prices never affects existing confirmed bookings—every booking permanently snapshots the applicable price, commission, and cancellation policy at checkout.
                </p>
              </div>
            </div>
          )}

          {step === 7 && (
            <div className="space-y-5">
              <div>
                <label className="block text-xs font-medium text-[#1e293b] mb-2">Operating Weekdays</label>
                <div className="flex flex-wrap gap-2">
                  {WEEKDAY_SHORT.map((lbl, idx) => {
                    const active = operatingDays.includes(idx);
                    return (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() =>
                          setOperatingDays((prev) =>
                            prev.includes(idx) ? prev.filter((d) => d !== idx) : [...prev, idx].sort(),
                          )
                        }
                        className={`px-3.5 py-1.5 text-xs border ${
                          active
                            ? 'bg-[#1e293b] text-white border-[#1e293b]'
                            : 'bg-white text-[#555e6b] border-[#e5dfd3]'
                        }`}
                      >
                        {lbl}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div>
                  <label className="block text-xs text-[#555e6b] mb-1">Open (GST)</label>
                  <input type="time" value={openTime} onChange={(e) => setOpenTime(e.target.value)} className="w-full px-2.5 py-2 border border-[#e5dfd3] font-mono text-xs" />
                </div>
                <div>
                  <label className="block text-xs text-[#555e6b] mb-1">Close (GST)</label>
                  <input type="time" value={closeTime} onChange={(e) => setCloseTime(e.target.value)} className="w-full px-2.5 py-2 border border-[#e5dfd3] font-mono text-xs" />
                </div>
                <div>
                  <label className="block text-xs text-[#555e6b] mb-1">Interval (min)</label>
                  <input type="number" min="15" max="240" value={slotIntervalMin} onChange={(e) => setSlotIntervalMin(e.target.value)} className="w-full px-2.5 py-2 border border-[#e5dfd3] font-mono text-xs" />
                </div>
                <div>
                  <label className="block text-xs text-[#555e6b] mb-1">Cutoff (min)</label>
                  <input type="number" min="0" max="10080" value={cutoffMinutes} onChange={(e) => setCutoffMinutes(e.target.value)} className="w-full px-2.5 py-2 border border-[#e5dfd3] font-mono text-xs" />
                </div>
                <div>
                  <label className="block text-xs text-[#555e6b] mb-1">Advance (days)</label>
                  <input type="number" min="1" max="365" value={advanceDays} onChange={(e) => setAdvanceDays(e.target.value)} className="w-full px-2.5 py-2 border border-[#e5dfd3] font-mono text-xs" />
                </div>
              </div>
              <div className="bg-[#f7f5f0] border border-[#e5dfd3] p-4">
                <p className="text-xs font-medium text-[#1e293b] mb-2">
                  Generated Daily Departure Preview ({generatedTimes.length} slots)
                </p>
                <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
                  {generatedTimes.map((t) => (
                    <span key={t} className="px-2 py-0.5 bg-white border border-[#e5dfd3] text-[#1e293b]">
                      {t}
                    </span>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1e293b] mb-1">
                  Blocked Dates (YYYY-MM-DD, comma-separated)
                </label>
                <input value={blockedDatesText} onChange={(e) => setBlockedDatesText(e.target.value)} placeholder="2026-12-31, 2027-01-01" className="w-full px-3 py-2 border border-[#e5dfd3] font-mono text-xs" />
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-[#1e293b]">Seasonal Windows</p>
                  <button
                    type="button"
                    onClick={() =>
                      setSeasonalWindows((prev) => [
                        ...prev,
                        {
                          windowId: `win_${Date.now()}`,
                          label: 'Peak Season',
                          startDate: '2026-11-01',
                          endDate: '2027-03-31',
                          openTime: '08:00',
                          closeTime: '17:30',
                          priceAdjustmentPct: 0,
                        },
                      ])
                    }
                    className="text-xs text-[#8b6d43] inline-flex items-center gap-1 hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add seasonal window
                  </button>
                </div>
                {seasonalWindows.map((w, idx) => (
                  <div key={w.windowId} className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-center bg-[#f7f5f0] p-2.5 border border-[#e5dfd3]">
                    <input value={w.label} onChange={(e) => setSeasonalWindows((prev) => prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))} className="px-2 py-1 bg-white border border-[#e5dfd3] text-xs" />
                    <input type="date" value={w.startDate} onChange={(e) => setSeasonalWindows((prev) => prev.map((x, i) => (i === idx ? { ...x, startDate: e.target.value } : x)))} className="px-2 py-1 bg-white border border-[#e5dfd3] font-mono text-[11px]" />
                    <input type="date" value={w.endDate} onChange={(e) => setSeasonalWindows((prev) => prev.map((x, i) => (i === idx ? { ...x, endDate: e.target.value } : x)))} className="px-2 py-1 bg-white border border-[#e5dfd3] font-mono text-[11px]" />
                    <input type="time" value={w.openTime} onChange={(e) => setSeasonalWindows((prev) => prev.map((x, i) => (i === idx ? { ...x, openTime: e.target.value } : x)))} className="px-2 py-1 bg-white border border-[#e5dfd3] font-mono text-[11px]" />
                    <input type="time" value={w.closeTime} onChange={(e) => setSeasonalWindows((prev) => prev.map((x, i) => (i === idx ? { ...x, closeTime: e.target.value } : x)))} className="px-2 py-1 bg-white border border-[#e5dfd3] font-mono text-[11px]" />
                    <button type="button" onClick={() => setSeasonalWindows((prev) => prev.filter((_, i) => i !== idx))} className="text-[#b91c1c] text-xs justify-self-end">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {step === 8 && (
            <SharedInventoryPanel
              supplier={supplier}
              resources={resources}
              options={options}
              onResourcesChange={setResources}
            />
          )}

          {step === 9 && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-[#555e6b] mb-1">Unit label</label>
                  <input value={unitLabel} onChange={(e) => setUnitLabel(e.target.value)} placeholder="jet ski / boat / 4x4" className="w-full px-3 py-2 border border-[#e5dfd3] text-xs" />
                </div>
                <div>
                  <label className="block text-xs text-[#555e6b] mb-1">Max participants / unit</label>
                  <input type="number" min="1" value={participantsPerUnit} onChange={(e) => setParticipantsPerUnit(e.target.value)} className="w-full px-3 py-2 border border-[#e5dfd3] font-mono text-xs" />
                </div>
                <div>
                  <label className="block text-xs text-[#555e6b] mb-1">Confirmation method</label>
                  <select value={confirmationMethod} onChange={(e) => setConfirmationMethod(e.target.value as ConfirmationMethod)} className="w-full px-3 py-2 border border-[#e5dfd3] text-xs bg-white">
                    <option value="instant">Instant confirmation</option>
                    <option value="manual">Manual review</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#555e6b] mb-1">Min age</label>
                  <input type="number" min="0" value={minAge} onChange={(e) => setMinAge(e.target.value)} className="w-full px-3 py-2 border border-[#e5dfd3] font-mono text-xs" />
                </div>
                <div>
                  <label className="block text-xs text-[#555e6b] mb-1">Max age</label>
                  <input type="number" min="0" value={maxAge} onChange={(e) => setMaxAge(e.target.value)} className="w-full px-3 py-2 border border-[#e5dfd3] font-mono text-xs" />
                </div>
                <div>
                  <label className="block text-xs text-[#555e6b] mb-1">Fitness level</label>
                  <select value={fitnessLevel} onChange={(e) => setFitnessLevel(e.target.value as typeof fitnessLevel)} className="w-full px-3 py-2 border border-[#e5dfd3] text-xs bg-white">
                    <option value="easy">Easy</option>
                    <option value="moderate">Moderate</option>
                    <option value="challenging">Challenging</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#555e6b] mb-1">Min guests / booking</label>
                  <input type="number" min="1" value={minPax} onChange={(e) => setMinPax(e.target.value)} className="w-full px-3 py-2 border border-[#e5dfd3] font-mono text-xs" />
                </div>
                <div>
                  <label className="block text-xs text-[#555e6b] mb-1">Max guests / booking</label>
                  <input type="number" min="1" value={maxPax} onChange={(e) => setMaxPax(e.target.value)} className="w-full px-3 py-2 border border-[#e5dfd3] font-mono text-xs" />
                </div>
              </div>
              <div className="flex flex-wrap gap-5 text-xs text-[#1e293b]">
                <label className="flex items-center gap-2"><input type="checkbox" checked={idRequired} onChange={(e) => setIdRequired(e.target.checked)} /> Valid ID / Passport required</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={licenseRequired} onChange={(e) => setLicenseRequired(e.target.checked)} /> Operator license required</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={waiverRequired} onChange={(e) => setWaiverRequired(e.target.checked)} /> Safety waiver required</label>
              </div>
              <div className="grid md:grid-cols-2 gap-3">
                <input value={dressCode} onChange={(e) => setDressCode(e.target.value)} placeholder="Dress code (e.g., swimwear recommended)" className="px-3 py-2 border border-[#e5dfd3] text-xs" />
                <input value={healthRestrictions} onChange={(e) => setHealthRestrictions(e.target.value)} placeholder="Health restrictions" className="px-3 py-2 border border-[#e5dfd3] text-xs" />
                <input value={accessibilityNotes} onChange={(e) => setAccessibilityNotes(e.target.value)} placeholder="Accessibility notes" className="md:col-span-2 px-3 py-2 border border-[#e5dfd3] text-xs" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1e293b] mb-1">Custom Booking Questions (one per line)</label>
                <textarea rows={2} value={customQuestionsText} onChange={(e) => setCustomQuestionsText(e.target.value)} placeholder="Do you prefer single or double rider allocation?" className="w-full px-3 py-2 border border-[#e5dfd3] text-xs" />
              </div>
            </div>
          )}

          {step === 10 && (
            <div className="space-y-4">
              <div className="grid md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#1e293b] mb-1">Cancellation Policy Tier</label>
                  <select value={policyType} onChange={(e) => setPolicyType(e.target.value as CancellationPolicy)} className="w-full px-3 py-2 border border-[#e5dfd3] text-sm bg-white">
                    <option value="flexible_24h">Flexible · Free cancellation up to 24h</option>
                    <option value="moderate_48h">Moderate · 50% refund up to 48h</option>
                    <option value="non_refundable">Non-refundable</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#555e6b] mb-1">Cutoff hours before departure</label>
                  <input type="number" min="0" value={customHoursBefore} onChange={(e) => setCustomHoursBefore(e.target.value)} className="w-full px-3 py-2 border border-[#e5dfd3] font-mono text-sm" />
                </div>
                <div>
                  <label className="block text-xs text-[#555e6b] mb-1">Refund % before cutoff</label>
                  <input type="number" min="0" max="100" value={refundPctBefore} onChange={(e) => setRefundPctBefore(e.target.value)} className="w-full px-3 py-2 border border-[#e5dfd3] font-mono text-sm" />
                </div>
                <div>
                  <label className="block text-xs text-[#555e6b] mb-1">Refund % after cutoff</label>
                  <input type="number" min="0" max="100" value={refundPctAfter} onChange={(e) => setRefundPctAfter(e.target.value)} className="w-full px-3 py-2 border border-[#e5dfd3] font-mono text-sm" />
                </div>
              </div>
              <textarea rows={2} value={cancelSummary} onChange={(e) => setCancelSummary(e.target.value)} placeholder="Customer-facing summary" className="w-full px-3 py-2 border border-[#e5dfd3] text-xs" />
              <textarea rows={2} value={weatherPolicy} onChange={(e) => setWeatherPolicy(e.target.value)} placeholder="Weather cancellation policy" className="w-full px-3 py-2 border border-[#e5dfd3] text-xs" />
              <div className="grid sm:grid-cols-2 gap-3 items-center">
                <label className="flex items-center gap-2 text-xs text-[#1e293b]">
                  <input type="checkbox" checked={rescheduleAllowed} onChange={(e) => setRescheduleAllowed(e.target.checked)} />
                  Allow customer rescheduling
                </label>
                {rescheduleAllowed && (
                  <input type="number" min="0" value={rescheduleHoursBefore} onChange={(e) => setRescheduleHoursBefore(e.target.value)} placeholder="Reschedule hours before" className="px-3 py-2 border border-[#e5dfd3] font-mono text-xs" />
                )}
              </div>
              <input value={noShowPolicy} onChange={(e) => setNoShowPolicy(e.target.value)} placeholder="No-show policy" className="w-full px-3 py-2 border border-[#e5dfd3] text-xs" />
            </div>
          )}

          {step === 11 && (
            <div className="space-y-5">
              <div className="grid md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#1e293b] mb-1">What to bring (one/line)</label>
                  <textarea rows={4} value={whatToBringText} onChange={(e) => setWhatToBringText(e.target.value)} className="w-full px-3 py-2 border border-[#e5dfd3] text-xs" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1e293b] mb-1">Not suitable for (one/line)</label>
                  <textarea rows={4} value={notSuitableText} onChange={(e) => setNotSuitableText(e.target.value)} className="w-full px-3 py-2 border border-[#e5dfd3] text-xs" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1e293b] mb-1">Know before you go (one/line)</label>
                  <textarea rows={4} value={knowBeforeText} onChange={(e) => setKnowBeforeText(e.target.value)} className="w-full px-3 py-2 border border-[#e5dfd3] text-xs" />
                </div>
              </div>
              <div className="grid md:grid-cols-2 gap-3">
                <input value={safetyGuidelines} onChange={(e) => setSafetyGuidelines(e.target.value)} placeholder="Safety guidelines" className="px-3 py-2 border border-[#e5dfd3] text-xs" />
                <input value={emergencyContact} onChange={(e) => setEmergencyContact(e.target.value)} placeholder="Emergency contact phone" className="px-3 py-2 border border-[#e5dfd3] text-xs" />
              </div>
              <label className="flex items-center gap-2 text-xs text-[#1e293b]">
                <input type="checkbox" checked={insuranceIncluded} onChange={(e) => setInsuranceIncluded(e.target.checked)} />
                Public liability / activity insurance included
              </label>

              {/* Add-ons */}
              <div className="border-t border-[#e5dfd3] pt-4 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-[#1e293b]">Optional Add-ons &amp; Extras</p>
                  <button
                    type="button"
                    onClick={() =>
                      setAddons((prev) => [
                        ...prev,
                        {
                          addonId: `add_${Date.now()}`,
                          name: '',
                          description: '',
                          priceMinor: 12000,
                          pricingBasis: 'per_unit',
                          optional: true,
                          active: true,
                        },
                      ])
                    }
                    className="text-xs text-[#8b6d43] inline-flex items-center gap-1 hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add extra
                  </button>
                </div>
                {addons.map((a, idx) => (
                  <div key={a.addonId} className="grid grid-cols-12 gap-2 items-center bg-[#f7f5f0] p-2.5 border border-[#e5dfd3]">
                    <input value={a.name} onChange={(e) => setAddons((prev) => prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))} placeholder="GoPro 4K Footage" className="col-span-4 px-2 py-1 bg-white border border-[#e5dfd3] text-xs" />
                    <input type="number" min="0" value={a.priceMinor / 100} onChange={(e) => setAddons((prev) => prev.map((x, i) => (i === idx ? { ...x, priceMinor: Math.round(Number(e.target.value || 0) * 100) } : x)))} placeholder="AED" className="col-span-3 px-2 py-1 bg-white border border-[#e5dfd3] font-mono text-xs" />
                    <select value={a.pricingBasis} onChange={(e) => setAddons((prev) => prev.map((x, i) => (i === idx ? { ...x, pricingBasis: e.target.value as ActivityAddon['pricingBasis'] } : x)))} className="col-span-4 px-2 py-1 bg-white border border-[#e5dfd3] text-xs">
                      <option value="per_unit">Per unit</option>
                      <option value="per_person">Per person</option>
                      <option value="per_booking">Per booking</option>
                    </select>
                    <button type="button" onClick={() => setAddons((prev) => prev.filter((_, i) => i !== idx))} className="col-span-1 text-[#b91c1c] justify-self-center">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {/* FAQs */}
              <div className="border-t border-[#e5dfd3] pt-4 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-[#1e293b]">Frequently Asked Questions</p>
                  <button
                    type="button"
                    onClick={() => setFaqs((prev) => [...prev, { question: '', answer: '' }])}
                    className="text-xs text-[#8b6d43] inline-flex items-center gap-1 hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add FAQ
                  </button>
                </div>
                {faqs.map((f, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 bg-[#f7f5f0] p-2.5 border border-[#e5dfd3]">
                    <input value={f.question} onChange={(e) => setFaqs((prev) => prev.map((x, i) => (i === idx ? { ...x, question: e.target.value } : x)))} placeholder="Question" className="col-span-5 px-2 py-1 bg-white border border-[#e5dfd3] text-xs" />
                    <input value={f.answer} onChange={(e) => setFaqs((prev) => prev.map((x, i) => (i === idx ? { ...x, answer: e.target.value } : x)))} placeholder="Answer" className="col-span-6 px-2 py-1 bg-white border border-[#e5dfd3] text-xs" />
                    <button type="button" onClick={() => setFaqs((prev) => prev.filter((_, i) => i !== idx))} className="col-span-1 text-[#b91c1c] justify-self-center">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {step === 12 && (
            <div className="space-y-5">
              <div className="bg-[#f7f5f0] border border-[#e5dfd3] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-5 h-5 text-[#166534]" />
                  <div>
                    <p className="text-xs font-semibold text-[#1e293b]">
                      Completion: {completion.pct}% ({completion.completedSteps.length}/12 steps ready)
                    </p>
                    <p className="text-[11px] text-[#555e6b]">
                      Once submitted, an administrator will review and publish your listing.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSubmitForApproval}
                  className="px-5 py-2.5 bg-[#166534] text-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#14532d] disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  Submit for Admin Approval
                </button>
              </div>
              <ActivityPreviewCard
                activity={draftSnapshot}
                options={options}
                media={media}
                resources={resources}
                showEarningsHint
              />
            </div>
          )}

          {/* Footer Navigation */}
          <div className="border-t border-rtg-border pt-5 flex flex-wrap items-center justify-between gap-3">
            <Button
              variant="secondary"
              disabled={step === 1 || saving}
              leftIcon={<ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={() => {
                setStep((s) => Math.max(1, s - 1));
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              Previous Step
            </Button>
            <div className="flex items-center gap-2">
              {step < 12 ? (
                <Button
                  loading={saving}
                  rightIcon={<ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />}
                  onClick={handleSaveAndContinue}
                >
                  Save and Continue
                </Button>
              ) : (
                <Button
                  loading={saving}
                  leftIcon={<Send className="w-3.5 h-3.5" aria-hidden="true" />}
                  onClick={handleSubmitForApproval}
                >
                  Submit for Approval
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
