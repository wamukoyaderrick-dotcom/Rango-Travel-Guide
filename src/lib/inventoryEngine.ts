import type {
  ActivityAddon,
  ActivityOption,
  ActivityRecord,
  InventoryResource,
  MaintenanceBlock,
  PricingModel,
  ResourceScheduleBlock,
} from '../types';

export function timeToMinutes(hhmm: string): number {
  const [hStr, mStr] = (hhmm || '00:00').split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return Math.max(0, Math.min(24 * 60, h * 60 + m));
}

export function minutesToTime(totalMinutes: number): string {
  const clamped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = String(Math.floor(clamped / 60)).padStart(2, '0');
  const m = String(clamped % 60).padStart(2, '0');
  return `${h}:${m}`;
}

export function isoDateToWeekday(dateLabel: string): number {
  const d = new Date(`${dateLabel}T00:00:00+04:00`);
  return Number.isNaN(d.getTime()) ? -1 : d.getUTCDay();
}

export function scheduleDocId(resourceId: string, dateLabel: string): string {
  return `${resourceId}_${dateLabel.replace(/-/g, '')}`;
}

/**
 * Calculates how many physical units (e.g., jet skis, boats, vehicles) are needed
 * for a given participant count and pricing/occupancy model.
 */
export function calculateUnitsRequired(params: {
  participantCount: number;
  participantsPerUnit: number;
  pricingModel: PricingModel;
  unitsRequiredPerBooking?: number;
}): number {
  const pax = Math.max(1, Math.floor(params.participantCount));
  const perUnit = Math.max(1, Math.floor(params.participantsPerUnit || 1));
  if (params.pricingModel === 'per_group') {
    return Math.max(1, Math.floor(params.unitsRequiredPerBooking || 1));
  }
  return Math.ceil(pax / perUnit);
}

/**
 * Calculates customer selling price, platform commission, and supplier net earnings
 * strictly in integer AED minor units (fils).
 */
export function calculateOptionPriceBreakdown(params: {
  unitPriceMinor: number;
  pricingModel: PricingModel;
  participantCount: number;
  participantsPerUnit: number;
  addonsTotalMinor?: number;
  commissionBps: number;
  vatBps?: number;
}): {
  unitsCharged: number;
  baseGrossMinor: number;
  addonsMinor: number;
  grossMinor: number;
  taxMinor: number;
  totalMinor: number;
  commissionMinor: number;
  supplierNetMinor: number;
} {
  const pax = Math.max(1, Math.floor(params.participantCount));
  const perUnit = Math.max(1, Math.floor(params.participantsPerUnit || 1));
  const addonsMinor = Math.max(0, Math.round(params.addonsTotalMinor || 0));
  const unitPrice = Math.max(0, Math.round(params.unitPriceMinor));

  let unitsCharged = pax;
  if (params.pricingModel === 'per_unit') {
    unitsCharged = Math.ceil(pax / perUnit);
  } else if (params.pricingModel === 'per_group') {
    unitsCharged = 1;
  }

  const baseGrossMinor = unitPrice * unitsCharged;
  const grossMinor = baseGrossMinor + addonsMinor;
  const vatBps = Math.max(0, params.vatBps || 0);
  // All taxes and fees are included in the listed price (no extra charges added at checkout).
  const taxMinor = vatBps > 0 ? Math.round((grossMinor * vatBps) / (10_000 + vatBps)) : 0;
  const totalMinor = grossMinor;
  const commissionMinor = Math.round((grossMinor * params.commissionBps) / 10_000);
  const supplierNetMinor = totalMinor - commissionMinor;

  return {
    unitsCharged,
    baseGrossMinor,
    addonsMinor,
    grossMinor,
    taxMinor,
    totalMinor,
    commissionMinor,
    supplierNetMinor,
  };
}

export function calculateAddonsTotalMinor(
  addons: ActivityAddon[],
  selectedQuantities: Record<string, number>,
  participantCount: number,
  unitsRequired: number,
): {
  totalMinor: number;
  snapshots: { addonId: string; name: string; priceMinor: number; quantity: number; totalMinor: number }[];
} {
  let totalMinor = 0;
  const snapshots: { addonId: string; name: string; priceMinor: number; quantity: number; totalMinor: number }[] = [];
  for (const addon of addons) {
    if (!addon.active) continue;
    const rawQty = selectedQuantities[addon.addonId] || 0;
    if (rawQty <= 0) continue;
    const mult =
      addon.pricingBasis === 'per_person'
        ? participantCount
        : addon.pricingBasis === 'per_unit'
          ? unitsRequired
          : rawQty;
    const lineTotal = addon.priceMinor * mult;
    totalMinor += lineTotal;
    snapshots.push({
      addonId: addon.addonId,
      name: addon.name,
      priceMinor: addon.priceMinor,
      quantity: mult,
      totalMinor: lineTotal,
    });
  }
  return { totalMinor, snapshots };
}

/**
 * Returns the occupied resource window [startMin, endMin) in minutes from midnight Asia/Dubai,
 * accounting for prep time before departure and turnaround time after completion.
 */
export function buildOccupiedWindow(params: {
  departureTime: string;
  durationMinutes: number;
  prepMinutes?: number;
  turnaroundMinutes?: number;
}): { startMin: number; endMin: number; label: string } {
  const dep = timeToMinutes(params.departureTime);
  const prep = Math.max(0, Math.floor(params.prepMinutes || 0));
  const dur = Math.max(15, Math.floor(params.durationMinutes || 60));
  const turn = Math.max(0, Math.floor(params.turnaroundMinutes || 0));
  const startMin = Math.max(0, dep - prep);
  const endMin = dep + dur + turn;
  return {
    startMin,
    endMin,
    label: `${minutesToTime(startMin)}–${minutesToTime(endMin)} GST`,
  };
}

/**
 * Sweep-line peak concurrent usage calculation across [windowStart, windowEnd).
 * Correctly ignores expired holds and non-overlapping bookings.
 */
export function computePeakConcurrentUsage(params: {
  blocks: ResourceScheduleBlock[];
  maintenanceBlocks?: MaintenanceBlock[];
  dateLabel?: string;
  windowStartMin: number;
  windowEndMin: number;
  nowMs?: number;
}): number {
  const nowMs = params.nowMs ?? Date.now();
  const events: { at: number; delta: number }[] = [];

  const pushInterval = (s: number, e: number, qty: number) => {
    const overlapStart = Math.max(params.windowStartMin, s);
    const overlapEnd = Math.min(params.windowEndMin, e);
    if (overlapStart >= overlapEnd || qty <= 0) return;
    events.push({ at: overlapStart, delta: qty });
    events.push({ at: overlapEnd, delta: -qty });
  };

  for (const b of params.blocks) {
    if (b.kind === 'hold' && b.expiresAtMs && b.expiresAtMs < nowMs) continue;
    pushInterval(b.startMin, b.endMin, b.quantity);
  }

  if (params.maintenanceBlocks && params.dateLabel) {
    for (const m of params.maintenanceBlocks) {
      if (m.dateLabel !== params.dateLabel) continue;
      pushInterval(timeToMinutes(m.startTime), timeToMinutes(m.endTime), m.quantityBlocked);
    }
  }

  if (events.length === 0) return 0;

  // Sort by timestamp ascending; process end (-delta) before start (+delta) at identical boundaries
  // so back-to-back slots (e.g., 10:00–11:00 and 11:00–12:00) do not falsely collide.
  events.sort((a, b) => (a.at !== b.at ? a.at - b.at : a.delta - b.delta));

  let current = 0;
  let peak = 0;
  for (const ev of events) {
    current += ev.delta;
    if (current > peak) peak = current;
  }
  return peak;
}

export function computeResourceAvailableUnits(params: {
  resource: Pick<InventoryResource, 'totalQuantity' | 'status' | 'maintenanceBlocks'>;
  blocks: ResourceScheduleBlock[];
  dateLabel: string;
  windowStartMin: number;
  windowEndMin: number;
  nowMs?: number;
}): { total: number; used: number; available: number } {
  if (params.resource.status !== 'active') {
    return { total: params.resource.totalQuantity, used: params.resource.totalQuantity, available: 0 };
  }
  const used = computePeakConcurrentUsage({
    blocks: params.blocks,
    maintenanceBlocks: params.resource.maintenanceBlocks,
    dateLabel: params.dateLabel,
    windowStartMin: params.windowStartMin,
    windowEndMin: params.windowEndMin,
    nowMs: params.nowMs,
  });
  return {
    total: params.resource.totalQuantity,
    used,
    available: Math.max(0, params.resource.totalQuantity - used),
  };
}

/**
 * Computes completion percentage (0..100) across the 12 Activity Configuration steps.
 */
export function computeActivityCompletion(params: {
  activity: Partial<ActivityRecord>;
  optionsCount: number;
  mediaCount: number;
  resourcesCount: number;
}): { pct: number; completedSteps: number[]; totalSteps: number } {
  const a = params.activity;
  const done: number[] = [];

  if (a.title && a.title.trim().length >= 3 && a.category && a.destination) done.push(1);
  if (a.description && a.description.trim().length >= 20 && (a.highlights?.length || 0) > 0) done.push(2);
  if (params.mediaCount > 0 || Boolean(a.imageUrl)) done.push(3);
  if (a.meetingPoint && a.meetingPoint.trim().length >= 3 && a.location?.address) done.push(4);
  if (params.optionsCount > 0) done.push(5);
  if ((a.basePriceMinor || 0) > 0) done.push(6);
  if ((a.scheduleConfig?.operatingDays?.length || 0) > 0 && a.scheduleConfig?.openTime) done.push(7);
  if (params.resourcesCount > 0 || (a.bookingRequirements?.maxParticipants || 0) > 0) done.push(8);
  if (a.bookingRequirements && a.bookingRequirements.maxParticipants >= 1) done.push(9);
  if (a.cancellationPolicy && a.cancellationConfig?.summary) done.push(10);
  if (a.additionalInfo && (a.additionalInfo.whatToBring.length > 0 || a.additionalInfo.faqs.length > 0 || a.additionalInfo.addons.length > 0 || Boolean(a.additionalInfo.safetyGuidelines))) {
    done.push(11);
  }
  if (done.length >= 9) done.push(12);

  return {
    pct: Math.round((done.length / 12) * 100),
    completedSteps: done,
    totalSteps: 12,
  };
}

/**
 * Generates departure time labels from operating hours + interval.
 */
export function generateDepartureTimes(
  openTime: string,
  closeTime: string,
  intervalMinutes: number,
  durationMinutes = 60,
): string[] {
  const start = timeToMinutes(openTime);
  const end = timeToMinutes(closeTime);
  const step = Math.max(15, Math.min(240, Math.floor(intervalMinutes || 60)));
  const out: string[] = [];
  for (let t = start; t + durationMinutes <= end && out.length < 24; t += step) {
    out.push(minutesToTime(t));
  }
  return out;
}

/**
 * Formats an option's availability summary across a given date.
 */
export function isOptionAvailableOnDate(
  option: ActivityOption,
  activity: ActivityRecord,
  dateLabel: string,
): { allowed: boolean; reason?: string } {
  if (option.status !== 'active') return { allowed: false, reason: 'Option is inactive.' };
  const weekday = isoDateToWeekday(dateLabel);
  if (weekday < 0) return { allowed: false, reason: 'Invalid date.' };
  if (option.blockedDates?.includes(dateLabel)) {
    return { allowed: false, reason: 'Date is blocked for this option.' };
  }
  if (activity.scheduleConfig?.blockedDates?.includes(dateLabel)) {
    return { allowed: false, reason: 'Activity is closed on this date.' };
  }
  const allowedDays =
    option.availableDays?.length > 0
      ? option.availableDays
      : activity.scheduleConfig?.operatingDays || [0, 1, 2, 3, 4, 5, 6];
  if (!allowedDays.includes(weekday)) {
    return { allowed: false, reason: 'Not operating on this day of the week.' };
  }
  return { allowed: true };
}
