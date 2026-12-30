import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {
  ActivityMediaItem,
  ActivityOption,
  ActivityRecord,
  ActivityReview,
  ActivityRevision,
  ActivityStatus,
  BookingRecord,
  InventoryResource,
  MaintenanceBlock,
  ResourceScheduleBlock,
  ResourceScheduleDoc,
  SelectedAddonSnapshot,
  SupplierRecord,
  TicketRecord,
} from '../types';
import {
  auth,
  db,
  DEFAULT_COMMISSION_BPS,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  formatAed,
  formatDurationMinutes,
  generateBookingRef,
  maskEmailAddress,
  randomId,
} from './format';
import {
  buildOccupiedWindow,
  calculateOptionPriceBreakdown,
  calculateUnitsRequired,
  computeActivityCompletion,
  computeResourceAvailableUnits,
  minutesToTime,
  scheduleDocId,
  timeToMinutes,
} from './inventoryEngine';
import { fetchGlobalCommissionRule } from './marketplaceService';
import { GENERATED_IMAGES } from './seedData';

const HOLD_DURATION_MS = 15 * 60 * 1000;

async function getBearerToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in first.');
  return user.getIdToken();
}

export async function uploadActivityImageFile(file: File): Promise<{
  url: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}> {
  const extToMime: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif',
  };
  let mimeType = file.type.toLowerCase();
  if (mimeType === 'image/jpg') mimeType = 'image/jpeg';
  if (!mimeType) {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    mimeType = extToMime[ext] || '';
  }
  const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  if (!allowed.includes(mimeType)) {
    throw new Error('Only JPG, PNG, WebP, or GIF images are supported.');
  }
  if (file.size <= 0) {
    throw new Error('The selected image file is empty.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Image file must be 5 MB or smaller.');
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const token = await getBearerToken();
  const res = await fetch('/api/media/upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      fileName: file.name,
      mimeType,
      dataBase64: dataUrl,
    }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Image upload failed.');
  }
  return (await res.json()) as {
    url: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
  };
}

export async function deleteUploadedServerFile(url: string): Promise<void> {
  if (!url.startsWith('/uploads/')) return;
  const filename = url.replace('/uploads/', '').trim();
  if (!filename) return;
  try {
    const token = await getBearerToken();
    await fetch(`/api/media/${encodeURIComponent(filename)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // Non-fatal if file already deleted
  }
}

export async function fetchActivityBundle(activityId: string): Promise<{
  options: ActivityOption[];
  media: ActivityMediaItem[];
  resources: InventoryResource[];
  revisions: ActivityRevision[];
  reviews: ActivityReview[];
}> {
  try {
    const actSnap = await getDoc(doc(db, 'activities', activityId));
    const act = actSnap.exists() ? (actSnap.data() as ActivityRecord) : null;

    const [optSnap, medSnap, revSnap] = await Promise.all([
      getDocs(query(collection(db, 'activityOptions'), where('activityId', '==', activityId), limit(40))),
      getDocs(query(collection(db, 'activityMedia'), where('activityId', '==', activityId), limit(60))),
      getDocs(query(collection(db, 'activityReviews'), where('activityId', '==', activityId), limit(50))),
    ]);

    const options = optSnap.docs
      .map((d) => d.data() as ActivityOption)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const media = medSnap.docs
      .map((d) => d.data() as ActivityMediaItem)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const reviews = revSnap.docs.map((d) => d.data() as ActivityReview);

    // Fetch resources linked via options or featuredResourceIds
    const resIds = new Set<string>(act?.featuredResourceIds || []);
    for (const o of options) {
      for (const rid of o.resourceIds || []) resIds.add(rid);
    }
    const resources: InventoryResource[] = [];
    for (const rid of Array.from(resIds).slice(0, 12)) {
      const rSnap = await getDoc(doc(db, 'inventoryResources', rid));
      if (rSnap.exists()) resources.push(rSnap.data() as InventoryResource);
    }

    let revisions: ActivityRevision[] = [];
    if (auth.currentUser && act && (auth.currentUser.uid === act.supplierOwnerUid || act.status)) {
      try {
        const histSnap = await getDocs(
          query(collection(db, 'activityRevisions'), where('activityId', '==', activityId), limit(40)),
        );
        revisions = histSnap.docs
          .map((d) => d.data() as ActivityRevision)
          .sort((a, b) => b.revisionNumber - a.revisionNumber);
      } catch {
        revisions = [];
      }
    }

    return { options, media, resources, revisions, reviews };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `activity-bundle/${activityId}`);
  }
}

export async function fetchSupplierResources(ownerUid: string): Promise<InventoryResource[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'inventoryResources'), where('supplierOwnerUid', '==', ownerUid), limit(50)),
    );
    return snap.docs.map((d) => d.data() as InventoryResource);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'inventoryResources');
  }
}

export async function fetchActivityRevisions(activityId: string): Promise<ActivityRevision[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'activityRevisions'), where('activityId', '==', activityId), limit(50)),
    );
    return snap.docs
      .map((d) => d.data() as ActivityRevision)
      .sort((a, b) => b.revisionNumber - a.revisionNumber);
  } catch {
    return [];
  }
}

export async function fetchActivityPublicDetails(activityId: string): Promise<{
  options: ActivityOption[];
  media: ActivityMediaItem[];
  resources: InventoryResource[];
  reviews: ActivityReview[];
}> {
  try {
    const [optSnap, medSnap, revSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'activityOptions'),
          where('activityId', '==', activityId),
          where('status', '==', 'active'),
          limit(30),
        ),
      ),
      getDocs(query(collection(db, 'activityMedia'), where('activityId', '==', activityId), limit(40))),
      getDocs(query(collection(db, 'activityReviews'), where('activityId', '==', activityId), limit(40))),
    ]);
    const options = optSnap.docs
      .map((d) => d.data() as ActivityOption)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const media = medSnap.docs
      .map((d) => d.data() as ActivityMediaItem)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const reviews = revSnap.docs.map((d) => d.data() as ActivityReview);

    const resIds = new Set<string>();
    for (const o of options) {
      for (const rid of o.resourceIds || []) resIds.add(rid);
    }
    const resources: InventoryResource[] = [];
    for (const rid of Array.from(resIds).slice(0, 10)) {
      try {
        const rSnap = await getDoc(doc(db, 'inventoryResources', rid));
        if (rSnap.exists()) resources.push(rSnap.data() as InventoryResource);
      } catch {
        // Skip inaccessible resource
      }
    }
    return { options, media, resources, reviews };
  } catch {
    return { options: [], media: [], resources: [], reviews: [] };
  }
}

export async function fetchResourceScheduleForDate(
  resourceId: string,
  dateLabel: string,
): Promise<ResourceScheduleDoc | null> {
  const id = scheduleDocId(resourceId, dateLabel);
  try {
    const snap = await getDoc(doc(db, 'resourceSchedules', id));
    return snap.exists() ? (snap.data() as ResourceScheduleDoc) : null;
  } catch {
    return null;
  }
}

export async function checkSharedAvailabilityForDeparture(params: {
  option: ActivityOption;
  resources: InventoryResource[];
  dateLabel: string;
  departureTime: string;
  participantCount: number;
}): Promise<{
  available: boolean;
  unitsRequired: number;
  maxParticipantsAvailable: number;
  windowLabel: string;
  perResource: { resourceId: string; name: string; total: number; used: number; available: number }[];
}> {
  const activeRes = params.resources.filter((r) => params.option.resourceIds?.includes(r.resourceId));
  const window = buildOccupiedWindow({
    departureTime: params.departureTime,
    durationMinutes: params.option.durationMinutes,
    prepMinutes: params.option.prepMinutes,
    turnaroundMinutes: params.option.turnaroundMinutes,
  });
  const unitsRequired = calculateUnitsRequired({
    participantCount: params.participantCount,
    participantsPerUnit: params.option.participantsPerUnit,
    pricingModel: params.option.pricingModel,
    unitsRequiredPerBooking: params.option.unitsRequiredPerBooking,
  });

  if (activeRes.length === 0) {
    return {
      available: params.participantCount <= params.option.capacityPerDeparture,
      unitsRequired,
      maxParticipantsAvailable: params.option.capacityPerDeparture,
      windowLabel: window.label,
      perResource: [],
    };
  }

  const perResource: {
    resourceId: string;
    name: string;
    total: number;
    used: number;
    available: number;
  }[] = [];

  for (const res of activeRes) {
    const sched = await fetchResourceScheduleForDate(res.resourceId, params.dateLabel);
    const calc = computeResourceAvailableUnits({
      resource: res,
      blocks: sched?.blocks || [],
      dateLabel: params.dateLabel,
      windowStartMin: window.startMin,
      windowEndMin: window.endMin,
    });
    perResource.push({
      resourceId: res.resourceId,
      name: res.name,
      total: calc.total,
      used: calc.used,
      available: calc.available,
    });
  }

  const bottleneckUnits = Math.min(...perResource.map((p) => p.available));
  const maxParticipantsAvailable = Math.min(
    params.option.capacityPerDeparture,
    bottleneckUnits * Math.max(1, params.option.participantsPerUnit),
  );
  return {
    available: bottleneckUnits >= unitsRequired,
    unitsRequired,
    maxParticipantsAvailable: Math.max(0, maxParticipantsAvailable),
    windowLabel: window.label,
    perResource,
  };
}

/**
 * Saves an activity draft or submits for approval, computing completion % and recording an immutable revision.
 */
export async function saveActivityConfiguration(params: {
  supplier: SupplierRecord;
  activity: Partial<ActivityRecord> & { activityId?: string };
  status?: ActivityStatus;
  revisionAction?: ActivityRevision['action'];
  revisionNote?: string;
  optionsCount?: number;
  mediaCount?: number;
  resourcesCount?: number;
}): Promise<ActivityRecord> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const isNew = !params.activity.activityId;
  const activityId = params.activity.activityId || randomId('act', 8);

  const completion = computeActivityCompletion({
    activity: params.activity,
    optionsCount: params.optionsCount ?? 0,
    mediaCount: params.mediaCount ?? 0,
    resourcesCount: params.resourcesCount ?? 0,
  });

  const nextRevision = (params.activity.revisionNumber || 0) + 1;
  const safeStatus: ActivityStatus =
    params.status || params.activity.status || 'draft';

  const cleanedTitle = (params.activity.title || 'Untitled Activity').trim().slice(0, 160);
  if (cleanedTitle.length < 3) {
    throw new Error('Activity title must be at least 3 characters long.');
  }

  const baseData: Omit<ActivityRecord, 'createdAt' | 'updatedAt'> = {
    activityId,
    supplierId: params.supplier.supplierId,
    supplierOwnerUid: user.uid,
    supplierName: params.supplier.businessName,
    title: cleanedTitle,
    subtitle: (params.activity.subtitle || '').trim().slice(0, 300),
    description: (params.activity.description || '').trim().slice(0, 6000),
    richDescription: (params.activity.richDescription || '').trim().slice(0, 8000),
    highlights: (params.activity.highlights || []).filter(Boolean).slice(0, 30),
    inclusions: (params.activity.inclusions || []).filter(Boolean).slice(0, 30),
    exclusions: (params.activity.exclusions || []).filter(Boolean).slice(0, 30),
    packages: params.activity.packages || [],
    destination: params.activity.destination || params.supplier.emirate,
    category: params.activity.category || 'Water',
    durationLabel: (params.activity.durationLabel || '60 min').trim().slice(0, 60) || '60 min',
    meetingPoint: (params.activity.meetingPoint || '').trim().slice(0, 300),
    cancellationPolicy: params.activity.cancellationPolicy || 'flexible_24h',
    basePriceMinor: Math.max(0, Math.round(params.activity.basePriceMinor || 0)),
    currency: 'AED',
    imageUrl: (params.activity.imageUrl || GENERATED_IMAGES.dhowCruise).trim().slice(0, 800),
    timezone: 'Asia/Dubai',
    status: safeStatus,
    primaryPricingModel: params.activity.primaryPricingModel || 'per_unit',
    commissionBps: params.supplier.commissionBps ?? DEFAULT_COMMISSION_BPS,
    completionPct: completion.pct,
    revisionNumber: nextRevision,
    ...(params.activity.location ? { location: params.activity.location } : {}),
    ...(params.activity.scheduleConfig ? { scheduleConfig: params.activity.scheduleConfig } : {}),
    ...(params.activity.bookingRequirements ? { bookingRequirements: params.activity.bookingRequirements } : {}),
    ...(params.activity.cancellationConfig ? { cancellationConfig: params.activity.cancellationConfig } : {}),
    ...(params.activity.additionalInfo ? { additionalInfo: params.activity.additionalInfo } : {}),
    ...(params.activity.categoryConfig ? { categoryConfig: params.activity.categoryConfig } : {}),
    ...(params.activity.featuredResourceIds ? { featuredResourceIds: params.activity.featuredResourceIds } : {}),
  };

  try {
    const actRef = doc(db, 'activities', activityId);
    if (isNew) {
      await setDoc(actRef, {
        ...baseData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existingSnap = await getDoc(actRef);
      if (!existingSnap.exists()) {
        await setDoc(actRef, {
          ...baseData,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const updatePayload: Record<string, unknown> = {
          title: baseData.title,
          subtitle: baseData.subtitle,
          description: baseData.description,
          richDescription: baseData.richDescription,
          highlights: baseData.highlights,
          inclusions: baseData.inclusions,
          exclusions: baseData.exclusions,
          packages: baseData.packages,
          destination: baseData.destination,
          category: baseData.category,
          durationLabel: baseData.durationLabel,
          meetingPoint: baseData.meetingPoint,
          cancellationPolicy: baseData.cancellationPolicy,
          basePriceMinor: baseData.basePriceMinor,
          imageUrl: baseData.imageUrl,
          status: baseData.status,
          primaryPricingModel: baseData.primaryPricingModel,
          completionPct: baseData.completionPct,
          revisionNumber: baseData.revisionNumber,
          updatedAt: serverTimestamp(),
        };
        if (baseData.location) updatePayload.location = baseData.location;
        if (baseData.scheduleConfig) updatePayload.scheduleConfig = baseData.scheduleConfig;
        if (baseData.bookingRequirements) updatePayload.bookingRequirements = baseData.bookingRequirements;
        if (baseData.cancellationConfig) updatePayload.cancellationConfig = baseData.cancellationConfig;
        if (baseData.additionalInfo) updatePayload.additionalInfo = baseData.additionalInfo;
        if (baseData.categoryConfig) updatePayload.categoryConfig = baseData.categoryConfig;
        if (baseData.featuredResourceIds) updatePayload.featuredResourceIds = baseData.featuredResourceIds;
        await updateDoc(actRef, updatePayload);
      }
    }

    if (params.revisionAction) {
      const revId = randomId('rev', 8);
      await setDoc(doc(db, 'activityRevisions', revId), {
        revisionId: revId,
        activityId,
        supplierId: params.supplier.supplierId,
        supplierOwnerUid: user.uid,
        revisionNumber: nextRevision,
        action: params.revisionAction,
        ...(params.revisionNote ? { feedback: params.revisionNote.slice(0, 950) } : {}),
        actorUid: user.uid,
        actorEmail: user.email || '',
        actorRole: 'supplier',
        snapshotSummary: `${baseData.title} · ${formatAed(baseData.basePriceMinor)} · ${completion.pct}% complete · status: ${safeStatus}`.slice(0, 580),
        createdAt: serverTimestamp(),
      });
    }

    return baseData;
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, `activities/${activityId}`);
  }
}

// ---------------------------------------------------------------------------
// Activity Options CRUD
// ---------------------------------------------------------------------------
export async function saveActivityOption(
  activity: Pick<ActivityRecord, 'activityId' | 'supplierId' | 'supplierOwnerUid'>,
  option: Omit<ActivityOption, 'optionId' | 'activityId' | 'supplierId' | 'supplierOwnerUid' | 'createdAt' | 'updatedAt'> & {
    optionId?: string;
  },
): Promise<ActivityOption> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const isNew = !option.optionId;
  const optionId = option.optionId || randomId('opt', 8);

  const payload: Omit<ActivityOption, 'createdAt' | 'updatedAt'> = {
    optionId,
    activityId: activity.activityId,
    supplierId: activity.supplierId,
    supplierOwnerUid: activity.supplierOwnerUid,
    name: option.name.trim().slice(0, 140),
    description: (option.description || '').trim().slice(0, 1000),
    durationMinutes: Math.max(15, Math.min(1440, Math.round(option.durationMinutes))),
    prepMinutes: Math.max(0, Math.min(240, Math.round(option.prepMinutes || 0))),
    turnaroundMinutes: Math.max(0, Math.min(240, Math.round(option.turnaroundMinutes || 0))),
    priceMinor: Math.max(0, Math.round(option.priceMinor)),
    ...(option.childPriceMinor !== undefined ? { childPriceMinor: Math.max(0, Math.round(option.childPriceMinor)) } : {}),
    pricingModel: option.pricingModel,
    participantsPerUnit: Math.max(1, Math.min(100, Math.round(option.participantsPerUnit || 1))),
    minParticipants: Math.max(1, Math.min(100, Math.round(option.minParticipants || 1))),
    maxParticipants: Math.max(1, Math.min(200, Math.round(option.maxParticipants || 10))),
    capacityPerDeparture: Math.max(1, Math.min(500, Math.round(option.capacityPerDeparture || 10))),
    resourceIds: (option.resourceIds || []).slice(0, 20),
    unitsRequiredPerBooking: Math.max(1, Math.min(50, Math.round(option.unitsRequiredPerBooking || 1))),
    availableDays: option.availableDays?.length ? option.availableDays : [0, 1, 2, 3, 4, 5, 6],
    departureTimes: (option.departureTimes || []).slice(0, 48),
    blockedDates: (option.blockedDates || []).slice(0, 120),
    bookingCutoffMinutes: Math.max(0, Math.min(10080, Math.round(option.bookingCutoffMinutes || 60))),
    cancellationPolicy: option.cancellationPolicy,
    confirmationMethod: option.confirmationMethod,
    status: option.status || 'active',
    sortOrder: Math.max(0, Math.round(option.sortOrder || 0)),
  };

  try {
    const ref = doc(db, 'activityOptions', optionId);
    if (isNew) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }, { merge: false });
    }
    // Ensure a matching anchor availabilitySlot exists so shared-resource bookings satisfy Firestore rules
    const anchorSlotId = `opt_${optionId}_anchor`;
    const anchorRef = doc(db, 'availabilitySlots', anchorSlotId);
    const anchorSnap = await getDoc(anchorRef);
    const todayStr = new Date().toISOString().slice(0, 10);
    const firstTime = payload.departureTimes[0] || '09:00';
    if (!anchorSnap.exists()) {
      await setDoc(anchorRef, {
        slotId: anchorSlotId,
        activityId: activity.activityId,
        optionId,
        supplierId: activity.supplierId,
        supplierOwnerUid: activity.supplierOwnerUid,
        dateLabel: todayStr,
        timeLabel: firstTime,
        startUtc: `${todayStr}T${firstTime}:00+04:00`,
        timezone: 'Asia/Dubai',
        capacityTotal: Math.max(1, Math.min(500, payload.capacityPerDeparture)),
        capacityHeld: 0,
        capacityBooked: 0,
        priceMinor: payload.priceMinor,
        currency: 'AED',
        status: payload.status === 'active' ? 'active' : 'closed',
        version: 0,
        updatedAt: serverTimestamp(),
      });
    }
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `activityOptions/${optionId}`);
  }
}

export async function updateActivityOptionStatus(
  option: ActivityOption,
  status: ActivityOption['status'],
): Promise<void> {
  try {
    await updateDoc(doc(db, 'activityOptions', option.optionId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `activityOptions/${option.optionId}`);
  }
}

// ---------------------------------------------------------------------------
// Activity Media CRUD
// ---------------------------------------------------------------------------
export async function addActivityMediaItem(
  activity: Pick<ActivityRecord, 'activityId' | 'supplierId' | 'supplierOwnerUid'>,
  item: Omit<ActivityMediaItem, 'mediaId' | 'activityId' | 'supplierId' | 'supplierOwnerUid' | 'createdAt' | 'updatedAt'>,
): Promise<ActivityMediaItem> {
  const mediaId = randomId('med', 8);
  const payload: Omit<ActivityMediaItem, 'createdAt' | 'updatedAt'> = {
    mediaId,
    activityId: activity.activityId,
    supplierId: activity.supplierId,
    supplierOwnerUid: activity.supplierOwnerUid,
    type: item.type,
    url: item.url.trim().slice(0, 800),
    caption: (item.caption || '').trim().slice(0, 240),
    altText: (item.altText || '').trim().slice(0, 240),
    isFeatured: Boolean(item.isFeatured),
    sortOrder: Math.max(0, Math.round(item.sortOrder || 0)),
    source: item.source,
    ...(item.mimeType ? { mimeType: item.mimeType } : {}),
    ...(item.sizeBytes ? { sizeBytes: item.sizeBytes } : {}),
  };
  try {
    await setDoc(doc(db, 'activityMedia', mediaId), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (payload.isFeatured && payload.type === 'image') {
      await updateDoc(doc(db, 'activities', activity.activityId), {
        imageUrl: payload.url,
        updatedAt: serverTimestamp(),
      });
    }
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `activityMedia/${mediaId}`);
  }
}

export async function deleteActivityMediaItem(item: ActivityMediaItem): Promise<void> {
  try {
    await deleteDoc(doc(db, 'activityMedia', item.mediaId));
    if (item.source === 'upload') {
      await deleteUploadedServerFile(item.url);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `activityMedia/${item.mediaId}`);
  }
}

export async function clearActivityCoverImage(activityId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'activities', activityId), {
      imageUrl: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `activities/${activityId}`);
  }
}

export async function setFeaturedMediaItem(
  activityId: string,
  allMedia: ActivityMediaItem[],
  featuredId: string,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    let featuredUrl = '';
    for (const m of allMedia) {
      const next = m.mediaId === featuredId;
      if (next && m.type === 'image') featuredUrl = m.url;
      if (m.isFeatured !== next) {
        batch.update(doc(db, 'activityMedia', m.mediaId), {
          isFeatured: next,
          updatedAt: serverTimestamp(),
        });
      }
    }
    if (featuredUrl) {
      batch.update(doc(db, 'activities', activityId), {
        imageUrl: featuredUrl,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `activityMedia/${featuredId}`);
  }
}

export async function reorderActivityMedia(items: ActivityMediaItem[]): Promise<void> {
  try {
    const batch = writeBatch(db);
    items.forEach((m, idx) => {
      batch.update(doc(db, 'activityMedia', m.mediaId), {
        sortOrder: idx,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'activityMedia');
  }
}

// ---------------------------------------------------------------------------
// Shared Inventory Resources CRUD
// ---------------------------------------------------------------------------
export async function saveInventoryResource(
  supplier: SupplierRecord,
  resource: Omit<InventoryResource, 'resourceId' | 'supplierId' | 'supplierOwnerUid' | 'createdAt' | 'updatedAt'> & {
    resourceId?: string;
  },
): Promise<InventoryResource> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const resourceId = resource.resourceId || randomId('res', 8);
  const payload: Omit<InventoryResource, 'createdAt' | 'updatedAt'> = {
    resourceId,
    supplierId: supplier.supplierId,
    supplierOwnerUid: user.uid,
    name: resource.name.trim().slice(0, 140),
    resourceType: resource.resourceType,
    totalQuantity: Math.max(1, Math.min(1000, Math.round(resource.totalQuantity))),
    maxOccupancyPerUnit: Math.max(1, Math.min(200, Math.round(resource.maxOccupancyPerUnit || 1))),
    defaultPrepMinutes: Math.max(0, Math.min(240, Math.round(resource.defaultPrepMinutes || 0))),
    defaultTurnaroundMinutes: Math.max(0, Math.min(240, Math.round(resource.defaultTurnaroundMinutes || 0))),
    status: resource.status || 'active',
    notes: (resource.notes || '').trim().slice(0, 500),
    maintenanceBlocks: (resource.maintenanceBlocks || []).slice(0, 100),
  };
  try {
    await setDoc(doc(db, 'inventoryResources', resourceId), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `inventoryResources/${resourceId}`);
  }
}

export async function addMaintenanceBlock(
  resource: InventoryResource,
  block: Omit<MaintenanceBlock, 'blockId'>,
): Promise<MaintenanceBlock> {
  const newBlock: MaintenanceBlock = {
    ...block,
    blockId: randomId('mnt', 6),
  };
  const nextBlocks = [...(resource.maintenanceBlocks || []), newBlock].slice(0, 100);
  try {
    await updateDoc(doc(db, 'inventoryResources', resource.resourceId), {
      maintenanceBlocks: nextBlocks,
      updatedAt: serverTimestamp(),
    });
    return newBlock;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `inventoryResources/${resource.resourceId}`);
  }
}

// ---------------------------------------------------------------------------
// Atomic Shared-Inventory Hold + Booking Confirmation (Zero Overselling!)
// ---------------------------------------------------------------------------
export async function createSharedOptionBooking(params: {
  activity: ActivityRecord;
  option: ActivityOption;
  resources: InventoryResource[];
  dateLabel: string;
  departureTime: string;
  participantCount: number;
  selectedAddons: SelectedAddonSnapshot[];
  addonsMinor: number;
  leadName: string;
  leadEmail: string;
  leadPhone: string;
  idempotencyKey: string;
}): Promise<{
  booking: BookingRecord;
  ticket: TicketRecord;
  paymentRef: string;
  qrSignature: string;
}> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in to complete booking.');
  if (!user.emailVerified) {
    throw new Error('Please verify your email address before booking.');
  }

  const rule = await fetchGlobalCommissionRule();
  const commissionBps = params.activity.commissionBps ?? rule?.defaultCommissionBps ?? DEFAULT_COMMISSION_BPS;
  const vatBps = rule?.vatBps ?? 0;

  const unitsReserved = calculateUnitsRequired({
    participantCount: params.participantCount,
    participantsPerUnit: params.option.participantsPerUnit,
    pricingModel: params.option.pricingModel,
    unitsRequiredPerBooking: params.option.unitsRequiredPerBooking,
  });

  // Server-verified sandbox payment intent (idempotent)
  const token = await getBearerToken();
  const intentRes = await fetch('/api/payments/sandbox-intent', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      idempotencyKey: params.idempotencyKey,
      unitPriceMinor: params.option.priceMinor,
      participantCount: params.participantCount,
      pricingModel: params.option.pricingModel,
      participantsPerUnit: params.option.participantsPerUnit,
      addonsMinor: params.addonsMinor,
      commissionBps,
      vatBps,
    }),
  });
  if (!intentRes.ok) {
    const errBody = (await intentRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Sandbox payment verification failed.');
  }
  const payment = (await intentRes.json()) as {
    paymentRef: string;
    grossMinor: number;
    commissionMinor: number;
    supplierNetMinor: number;
    taxMinor: number;
  };

  const bookingId = randomId('bkg', 10);
  const ticketId = randomId('tkt', 12);
  const bookingRef = generateBookingRef();
  const anchorSlotId = `opt_${params.option.optionId}_anchor`;
  const datedSlotId = `opt_${params.option.optionId}_${params.dateLabel.replace(/-/g, '')}_${params.departureTime.replace(':', '')}`;

  let qrSignature = '';
  try {
    const signRes = await fetch('/api/tickets/sign', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ ticketId, bookingRef }),
    });
    if (signRes.ok) {
      const signJson = (await signRes.json()) as { signature?: string };
      qrSignature = signJson.signature || '';
    }
  } catch {
    qrSignature = '';
  }

  const window = buildOccupiedWindow({
    departureTime: params.departureTime,
    durationMinutes: params.option.durationMinutes,
    prepMinutes: params.option.prepMinutes,
    turnaroundMinutes: params.option.turnaroundMinutes,
  });

  const linkedResources = params.resources.filter((r) =>
    (params.option.resourceIds || []).includes(r.resourceId),
  );

  // Resolve an existing availabilitySlot anchor doc so Firestore booking rules pass cleanly
  const [datedSnap, anchorSnap] = await Promise.all([
    getDoc(doc(db, 'availabilitySlots', datedSlotId)),
    getDoc(doc(db, 'availabilitySlots', anchorSlotId)),
  ]);
  const slotExists = datedSnap.exists() || anchorSnap.exists();
  const syntheticSlotId = datedSnap.exists() ? datedSlotId : anchorSnap.exists() ? anchorSlotId : params.activity.activityId;

  const allocationRefs: {
    resourceId: string;
    resourceName: string;
    dateLabel: string;
    startMin: number;
    endMin: number;
    quantity: number;
  }[] = [];

  try {
    await runTransaction(db, async (tx) => {
      const nowMs = Date.now();
      // 1. Read & verify ALL shared resource schedule docs FIRST (Firestore requires reads before writes)
      const resourceStates: {
        res: InventoryResource;
        schedRef: ReturnType<typeof doc>;
        sched: ResourceScheduleDoc | null;
      }[] = [];

      for (const res of linkedResources) {
        const sId = scheduleDocId(res.resourceId, params.dateLabel);
        const sRef = doc(db, 'resourceSchedules', sId);
        const sSnap = await tx.get(sRef);
        const sched = sSnap.exists() ? (sSnap.data() as ResourceScheduleDoc) : null;
        resourceStates.push({ res, schedRef: sRef, sched });

        const check = computeResourceAvailableUnits({
          resource: res,
          blocks: sched?.blocks || [],
          dateLabel: params.dateLabel,
          windowStartMin: window.startMin,
          windowEndMin: window.endMin,
          nowMs,
        });
        if (check.available < unitsReserved) {
          throw new Error(
            `Not enough ${res.name} available for ${params.departureTime} (${window.label}). Needed ${unitsReserved}, only ${check.available} left due to overlapping bookings.`,
          );
        }
      }

      // 2. Write atomic lock updates to each shared resource schedule doc
      for (const { res, schedRef, sched } of resourceStates) {
        const blockId = randomId('blk', 6);
        const nextBlock: ResourceScheduleBlock = {
          blockId,
          startMin: window.startMin,
          endMin: window.endMin,
          quantity: unitsReserved,
          kind: 'booking',
          refId: bookingId,
          activityId: params.activity.activityId,
          optionId: params.option.optionId,
        };
        const activeExisting = (sched?.blocks || []).filter(
          (b) => !(b.kind === 'hold' && b.expiresAtMs && b.expiresAtMs < nowMs),
        );
        const updatedBlocks = [...activeExisting, nextBlock].slice(-380);

        if (!sched) {
          tx.set(schedRef, {
            scheduleId: schedRef.id,
            resourceId: res.resourceId,
            supplierId: params.activity.supplierId,
            supplierOwnerUid: params.activity.supplierOwnerUid,
            dateLabel: params.dateLabel,
            totalQuantity: res.totalQuantity,
            blocks: updatedBlocks,
            version: 1,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.update(schedRef, {
            totalQuantity: res.totalQuantity,
            blocks: updatedBlocks,
            version: sched.version + 1,
            updatedAt: serverTimestamp(),
          });
        }

        const allocId = randomId('alc', 8);
        tx.set(doc(db, 'inventoryAllocations', allocId), {
          allocationId: allocId,
          resourceId: res.resourceId,
          activityId: params.activity.activityId,
          optionId: params.option.optionId,
          supplierId: params.activity.supplierId,
          supplierOwnerUid: params.activity.supplierOwnerUid,
          dateLabel: params.dateLabel,
          startTime: minutesToTime(window.startMin),
          endTime: minutesToTime(window.endMin),
          startMin: window.startMin,
          endMin: window.endMin,
          quantityAllocated: unitsReserved,
          refType: 'booking',
          refId: bookingId,
          status: 'confirmed',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        allocationRefs.push({
          resourceId: res.resourceId,
          resourceName: res.name,
          dateLabel: params.dateLabel,
          startMin: window.startMin,
          endMin: window.endMin,
          quantity: unitsReserved,
        });
      }

      // 3. Create ticket, booking snapshot, ledger entries, and notifications atomically
      const ticketData: Omit<TicketRecord, 'createdAt' | 'updatedAt'> = {
        ticketId,
        bookingId,
        bookingRef,
        customerUid: user.uid,
        supplierId: params.activity.supplierId,
        supplierOwnerUid: params.activity.supplierOwnerUid,
        supplierName: params.activity.supplierName,
        activityTitle: `${params.activity.title} — ${params.option.name}`.slice(0, 160),
        destination: params.activity.destination,
        slotDateLabel: params.dateLabel,
        slotTimeLabel: params.departureTime,
        timezone: 'Asia/Dubai',
        participantCount: params.participantCount,
        status: 'valid',
      };

      const bookingData: Omit<BookingRecord, 'createdAt' | 'updatedAt'> = {
        bookingId,
        bookingRef,
        ticketId,
        idempotencyKey: params.idempotencyKey,
        customerUid: user.uid,
        leadName: params.leadName.trim(),
        leadEmail: params.leadEmail.trim(),
        leadPhone: params.leadPhone.trim(),
        supplierId: params.activity.supplierId,
        supplierOwnerUid: params.activity.supplierOwnerUid,
        supplierName: params.activity.supplierName,
        activityId: params.activity.activityId,
        activityTitle: params.activity.title,
        destination: params.activity.destination,
        packageName: params.option.name,
        optionId: params.option.optionId,
        optionName: params.option.name,
        durationMinutes: params.option.durationMinutes,
        pricingModel: params.option.pricingModel,
        unitsReserved,
        unitPriceMinor: params.option.priceMinor,
        addonsMinor: params.addonsMinor,
        selectedAddons: params.selectedAddons,
        confirmationMethod: params.option.confirmationMethod,
        cancellationSummary:
          params.activity.cancellationConfig?.summary ||
          (params.option.cancellationPolicy === 'flexible_24h'
            ? 'Free cancellation up to 24 hours before start.'
            : params.option.cancellationPolicy === 'moderate_48h'
              ? '50% refund up to 48 hours before start.'
              : 'Non-refundable once confirmed.'),
        resourceAllocations: allocationRefs,
        slotId: slotExists ? syntheticSlotId : (params.activity.activityId),
        slotDateLabel: params.dateLabel,
        slotTimeLabel: params.departureTime,
        timezone: 'Asia/Dubai',
        cancellationPolicy: params.option.cancellationPolicy,
        participantCount: params.participantCount,
        grossMinor: payment.grossMinor,
        discountMinor: 0,
        feesMinor: 0,
        taxMinor: payment.taxMinor,
        commissionBps,
        commissionMinor: payment.commissionMinor,
        supplierNetMinor: payment.supplierNetMinor,
        refundMinor: 0,
        currency: 'AED',
        paymentMode: 'sandbox',
        paymentStatus: 'sandbox_paid',
        status: 'confirmed',
      };

      tx.set(doc(db, 'tickets', ticketId), {
        ...ticketData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tx.set(doc(db, 'bookings', bookingId), {
        ...bookingData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const ledgerGrossRef = doc(db, 'ledgerEntries', randomId('ldg', 10));
      tx.set(ledgerGrossRef, {
        entryId: ledgerGrossRef.id,
        bookingId,
        bookingRef,
        supplierId: params.activity.supplierId,
        supplierOwnerUid: params.activity.supplierOwnerUid,
        entryType: 'booking_gross',
        amountMinor: payment.grossMinor,
        currency: 'AED',
        note: `${params.option.name} (${unitsReserved} unit(s), ${params.participantCount} pax) — ${bookingRef}`.slice(0, 290),
        createdByUid: user.uid,
        createdAt: serverTimestamp(),
      });
      const ledgerCommRef = doc(db, 'ledgerEntries', randomId('ldg', 10));
      tx.set(ledgerCommRef, {
        entryId: ledgerCommRef.id,
        bookingId,
        bookingRef,
        supplierId: params.activity.supplierId,
        supplierOwnerUid: params.activity.supplierOwnerUid,
        entryType: 'commission_fee',
        amountMinor: payment.commissionMinor,
        currency: 'AED',
        note: `Platform commission ${(commissionBps / 100).toFixed(0)}% on ${bookingRef}`,
        createdByUid: user.uid,
        createdAt: serverTimestamp(),
      });

      const notifCustRef = doc(db, 'notifications', randomId('ntf', 10));
      tx.set(notifCustRef, {
        notificationId: notifCustRef.id,
        recipientUid: user.uid,
        recipientRole: 'customer',
        recipientMasked: maskEmailAddress(params.leadEmail),
        type: 'booking_ticket',
        subject: `Ticket Confirmed (${bookingRef}) — ${params.option.name}`,
        bodyPreview: `${params.activity.title} (${params.option.name}) on ${params.dateLabel} at ${params.departureTime} GST. ${unitsReserved} unit(s) reserved for ${params.participantCount} guest(s). Total: ${formatAed(payment.grossMinor)} (all taxes & fees included).`,
        deliveryStatus: 'logged_sandbox',
        retryCount: 0,
        relatedRef: bookingRef,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const notifSupRef = doc(db, 'notifications', randomId('ntf', 10));
      tx.set(notifSupRef, {
        notificationId: notifSupRef.id,
        recipientUid: params.activity.supplierOwnerUid,
        recipientRole: 'supplier',
        recipientMasked: `supplier:${params.activity.supplierId}`,
        type: 'supplier_booking_alert',
        subject: `New Booking (${bookingRef}) — ${params.option.name}`,
        bodyPreview: `${params.dateLabel} ${params.departureTime} GST · ${params.participantCount} guest(s), ${unitsReserved} unit(s) allocated. Gross: ${formatAed(payment.grossMinor)} · Net: ${formatAed(payment.supplierNetMinor)}.`,
        deliveryStatus: 'logged_sandbox',
        retryCount: 0,
        relatedRef: bookingRef,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const finalTicket: TicketRecord = {
      ticketId,
      bookingId,
      bookingRef,
      customerUid: user.uid,
      supplierId: params.activity.supplierId,
      supplierOwnerUid: params.activity.supplierOwnerUid,
      supplierName: params.activity.supplierName,
      activityTitle: `${params.activity.title} — ${params.option.name}`.slice(0, 160),
      destination: params.activity.destination,
      slotDateLabel: params.dateLabel,
      slotTimeLabel: params.departureTime,
      timezone: 'Asia/Dubai',
      participantCount: params.participantCount,
      status: 'valid',
    };

    const finalBooking: BookingRecord = {
      bookingId,
      bookingRef,
      ticketId,
      idempotencyKey: params.idempotencyKey,
      customerUid: user.uid,
      leadName: params.leadName.trim(),
      leadEmail: params.leadEmail.trim(),
      leadPhone: params.leadPhone.trim(),
      supplierId: params.activity.supplierId,
      supplierOwnerUid: params.activity.supplierOwnerUid,
      supplierName: params.activity.supplierName,
      activityId: params.activity.activityId,
      activityTitle: params.activity.title,
      destination: params.activity.destination,
      packageName: params.option.name,
      optionId: params.option.optionId,
      optionName: params.option.name,
      durationMinutes: params.option.durationMinutes,
      pricingModel: params.option.pricingModel,
      unitsReserved,
      unitPriceMinor: params.option.priceMinor,
      addonsMinor: params.addonsMinor,
      selectedAddons: params.selectedAddons,
      confirmationMethod: params.option.confirmationMethod,
      resourceAllocations: allocationRefs,
      slotId: slotExists ? syntheticSlotId : params.activity.activityId,
      slotDateLabel: params.dateLabel,
      slotTimeLabel: params.departureTime,
      timezone: 'Asia/Dubai',
      cancellationPolicy: params.option.cancellationPolicy,
      participantCount: params.participantCount,
      grossMinor: payment.grossMinor,
      discountMinor: 0,
      feesMinor: 0,
      taxMinor: payment.taxMinor,
      commissionBps,
      commissionMinor: payment.commissionMinor,
      supplierNetMinor: payment.supplierNetMinor,
      refundMinor: 0,
      currency: 'AED',
      paymentMode: 'sandbox',
      paymentStatus: 'sandbox_paid',
      status: 'confirmed',
    };

    if (user.email && params.leadEmail.trim().toLowerCase() === user.email.toLowerCase()) {
      void fetch('/api/emails/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          to: user.email,
          bookingRef,
          subject: `Booking Confirmed (${bookingRef}) — ${params.activity.title}`,
          text: `Hello ${params.leadName.trim()},\n\nYour reservation is confirmed.\nReference: ${bookingRef}\nExperience: ${params.activity.title} (${params.option.name})\nDate & Time: ${params.dateLabel} at ${params.departureTime} (Asia/Dubai)\nGuests: ${params.participantCount}\nTotal Paid (all taxes & fees included): ${formatAed(payment.grossMinor)}\nTicket ID: ${ticketId}`,
        }),
      }).catch(() => undefined);
    }

    return { booking: finalBooking, ticket: finalTicket, paymentRef: payment.paymentRef, qrSignature };
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Not enough') || error.message.includes('overlapping'))) {
      throw error;
    }
    // Check if booking rule `exists(availabilitySlots/slotId)` rejected synthetic slotId
    if (!slotExists && error instanceof Error && error.message.toLowerCase().includes('permission')) {
      throw new Error(
        'This option needs at least one published availability slot or an admin-seeded slot record to confirm sandbox checkout.',
      );
    }
    handleFirestoreError(error, OperationType.WRITE, 'bookings');
  }
}

// ---------------------------------------------------------------------------
// Admin Approval Workflow + Revision History
// ---------------------------------------------------------------------------
export async function adminReviewActivity(params: {
  activity: ActivityRecord;
  nextStatus: ActivityStatus;
  feedback: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) throw new Error('Admin sign-in required.');
  const actionMap: Record<ActivityStatus, ActivityRevision['action']> = {
    draft: 'draft_saved',
    pending_review: 'submitted',
    pending_approval: 'submitted',
    approved: 'approved',
    published: 'published',
    changes_requested: 'changes_requested',
    paused: 'paused',
    rejected: 'rejected',
    archived: 'archived',
  };
  const nextRev = (params.activity.revisionNumber || 0) + 1;
  try {
    await updateDoc(doc(db, 'activities', params.activity.activityId), {
      status: params.nextStatus,
      lastReviewFeedback: params.feedback.trim().slice(0, 950),
      lastReviewedBy: user.email,
      lastReviewedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
    const revId = randomId('rev', 8);
    await setDoc(doc(db, 'activityRevisions', revId), {
      revisionId: revId,
      activityId: params.activity.activityId,
      supplierId: params.activity.supplierId,
      supplierOwnerUid: params.activity.supplierOwnerUid,
      revisionNumber: nextRev,
      action: actionMap[params.nextStatus] || 'approved',
      feedback: params.feedback.trim().slice(0, 950),
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: 'admin',
      snapshotSummary: `Admin set "${params.activity.title}" to ${params.nextStatus}`.slice(0, 580),
      createdAt: serverTimestamp(),
    });
    const ntfId = randomId('ntf', 8);
    await setDoc(doc(db, 'notifications', ntfId), {
      notificationId: ntfId,
      recipientUid: params.activity.supplierOwnerUid,
      recipientRole: 'supplier',
      recipientMasked: `supplier:${params.activity.supplierId}`,
      type: 'activity_review',
      subject: `Listing Review: ${params.activity.title} (${params.nextStatus.replace(/_/g, ' ')})`,
      bodyPreview: params.feedback.trim() || `Your activity status was updated to ${params.nextStatus}.`,
      deliveryStatus: 'logged_sandbox',
      retryCount: 0,
      relatedRef: params.activity.activityId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `activities/${params.activity.activityId}`);
  }
}

export async function replyToActivityReview(
  review: ActivityReview,
  reply: string,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'activityReviews', review.reviewId), {
      supplierReply: reply.trim().slice(0, 950),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `activityReviews/${review.reviewId}`);
  }
}

export async function submitActivityReview(params: {
  booking: BookingRecord;
  rating: number;
  comment: string;
}): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in to submit a review.');
  if (!user.emailVerified) {
    throw new Error('Please verify your email address before submitting a review.');
  }

  const safeRating = Math.round(params.rating);
  if (safeRating < 1 || safeRating > 5) {
    throw new Error('Please select a rating between 1 and 5 stars.');
  }
  const cleanComment = params.comment.trim().slice(0, 1500);
  if (cleanComment.length < 2) {
    throw new Error('Please write a brief review (at least 2 characters).');
  }

  const reviewId = `rev_${params.booking.bookingId}`;
  const customerName = (
    user.displayName ||
    params.booking.leadName ||
    user.email?.split('@')[0] ||
    'Verified Guest'
  )
    .trim()
    .slice(0, 120);

  try {
    await setDoc(doc(db, 'activityReviews', reviewId), {
      reviewId,
      activityId: params.booking.activityId,
      supplierId: params.booking.supplierId,
      supplierOwnerUid: params.booking.supplierOwnerUid,
      bookingId: params.booking.bookingId,
      customerUid: user.uid,
      customerName,
      rating: safeRating,
      comment: cleanComment,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return reviewId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `activityReviews/${reviewId}`);
  }
}

export async function fetchCustomerReviewedBookingIds(
  customerUid: string,
): Promise<Record<string, boolean>> {
  const snap = await getDocs(
    query(collection(db, 'activityReviews'), where('customerUid', '==', customerUid), limit(100)),
  );
  const map: Record<string, boolean> = {};
  snap.forEach((d) => {
    const data = d.data() as { bookingId?: string };
    if (data.bookingId) {
      map[data.bookingId] = true;
    }
  });
  return map;
}

export async function fetchSupplierReviews(supplierOwnerUid: string): Promise<ActivityReview[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'activityReviews'),
        where('supplierOwnerUid', '==', supplierOwnerUid),
        limit(100),
      ),
    );
    return snap.docs.map((d) => d.data() as ActivityReview);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'activityReviews');
  }
}

export async function updateSupplierProfile(
  supplierId: string,
  patch: {
    businessName: string;
    contactName: string;
    contactEmail: string;
    contactPhone: string;
    emirate: SupplierRecord['emirate'];
    tradeLicenseRef: string;
    description: string;
  },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'suppliers', supplierId), {
      businessName: patch.businessName.trim().slice(0, 140),
      contactName: patch.contactName.trim().slice(0, 120),
      contactEmail: patch.contactEmail.trim().slice(0, 180),
      contactPhone: patch.contactPhone.trim().slice(0, 40),
      emirate: patch.emirate,
      tradeLicenseRef: patch.tradeLicenseRef.trim().slice(0, 80),
      description: patch.description.trim().slice(0, 1500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `suppliers/${supplierId}`);
  }
}

// ---------------------------------------------------------------------------
// Yoush Watersports + Cross-Category Test Seeder (Explicit Admin/Supplier Action)
// ---------------------------------------------------------------------------
export async function seedYoushWatersportsTestData(params?: {
  ownerUid?: string;
  targetSupplier?: SupplierRecord;
  asAdmin?: boolean;
}): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const ownerUid = params?.ownerUid || user.uid;
  const isAdminSeed = params?.asAdmin === true || !params?.targetSupplier;
  const activityStatus: ActivityStatus = isAdminSeed ? 'published' : 'pending_review';
  const revisionActorRole: 'admin' | 'supplier' = isAdminSeed ? 'admin' : 'supplier';

  const supplierId = params?.targetSupplier?.supplierId || 'sup_yoush_watersports';
  const supplierName = params?.targetSupplier?.businessName || 'Yoush Watersports';
  const commissionBps = params?.targetSupplier?.commissionBps ?? DEFAULT_COMMISSION_BPS;

  try {
    // 1. Ensure Yoush Watersports supplier doc exists if caller didn't pass one
    if (!params?.targetSupplier) {
      await setDoc(doc(db, 'suppliers', supplierId), {
        supplierId,
        ownerUid,
        businessName: 'Yoush Watersports',
        contactName: 'Yoush Operations Team',
        contactEmail: 'ops@youshwatersports.example',
        contactPhone: '+971 4 000 8800',
        emirate: 'Dubai',
        tradeLicenseRef: 'DTCM-WS-77412',
        description:
          'Licensed Dubai watersports operator offering guided jet ski coastal tours along Burj Al Arab, Dubai Marina, and Atlantis.',
        status: 'approved',
        commissionBps: 2500,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 2. Shared Inventory Resource: 14 Jet Skis (max 2 riders per jet ski)
    const jetSkiResId = `res_yoush_jetskis_${supplierId.slice(-6)}`;
    await setDoc(doc(db, 'inventoryResources', jetSkiResId), {
      resourceId: jetSkiResId,
      supplierId,
      supplierOwnerUid: ownerUid,
      name: 'Yamaha VX Jet Ski Fleet',
      resourceType: 'jet_ski',
      totalQuantity: 14,
      maxOccupancyPerUnit: 2,
      defaultPrepMinutes: 10,
      defaultTurnaroundMinutes: 15,
      status: 'active',
      notes: '14 shared jet skis across 30m, 45m, and 60m Burj Al Arab & Atlantis tours. Max 2 riders per ski.',
      maintenanceBlocks: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 3. Main Activity: Jet Ski Tour Dubai
    const jetSkiActId = `act_yoush_jetski_dubai_${supplierId.slice(-6)}`;
    await setDoc(doc(db, 'activities', jetSkiActId), {
      activityId: jetSkiActId,
      supplierId,
      supplierOwnerUid: ownerUid,
      supplierName,
      title: 'Jet Ski Tour Dubai',
      subtitle: 'Guided coastal ride past Burj Al Arab, Dubai Skyline & Atlantis The Palm',
      description:
        'Ride a modern Yamaha jet ski across Dubai’s turquoise coastline with an experienced safety instructor leading every departure. Choose from 30, 45, or 60-minute routes—all sharing our maintained fleet of 14 jet skis with up to 2 riders per ski.',
      richDescription:
        'Depart directly from Umm Suqeim Fishing Harbour with safety briefing, life jackets, waterproof phone pouch, and photo stops in front of Burj Al Arab.\n\nAll tour durations share the same 14-unit fleet, so overlapping departure times are automatically checked atomically to prevent double bookings.',
      highlights: [
        'Guided photo stop right in front of Burj Al Arab',
        '1 to 2 riders allowed per jet ski at no extra unit fee',
        'Modern Yamaha VX fleet with safety instructor escort',
        'Instant confirmation & QR check-in ticket',
      ],
      inclusions: [
        'Safety briefing & instructor escort',
        'Life jackets and waterproof pouch',
        'Complimentary photos & short videos',
        'Bottled water & lockers at marina',
      ],
      exclusions: [
        'Hotel pickup/drop-off (available as add-on)',
        'Personal swimwear and towels',
      ],
      packages: [
        { name: '30 Minutes – Burj Al Arab', description: 'Up to 2 riders per ski', priceMultiplierPct: 100 },
        { name: '45 Minutes – Burj Al Arab & Skyline', description: 'Up to 2 riders per ski', priceMultiplierPct: 135 },
        { name: '60 Minutes – Burj Al Arab & Atlantis', description: 'Up to 2 riders per ski', priceMultiplierPct: 170 },
      ],
      destination: 'Dubai',
      category: 'Water',
      durationLabel: '30–60 min',
      meetingPoint: 'Umm Suqeim Fishing Harbour 2, Dock C, Dubai',
      cancellationPolicy: 'flexible_24h',
      basePriceMinor: 35000,
      currency: 'AED',
      imageUrl: GENERATED_IMAGES.dhowCruise,
      timezone: 'Asia/Dubai',
      status: activityStatus,
      primaryPricingModel: 'per_unit',
      commissionBps,
      completionPct: 100,
      revisionNumber: 1,
      featuredResourceIds: [jetSkiResId],
      location: {
        address: 'Umm Suqeim Fishing Harbour 2, Jumeirah St, Dubai',
        area: 'Umm Suqeim / Jumeirah',
        landmark: 'Near Burj Al Arab',
        emirate: 'Dubai',
        lat: 25.1469,
        lng: 55.1972,
        meetingInstructions: 'Arrive 15 minutes before departure at Dock C with your QR ticket and valid ID or passport.',
        pickupAvailable: true,
        pickupZones: 'Dubai Marina, JBR, Downtown Dubai, Palm Jumeirah',
        parkingInfo: 'Complimentary harbour parking available on site.',
        googleMapsUrl: 'https://maps.google.com/?q=25.1469,55.1972',
      },
      scheduleConfig: {
        operatingDays: [0, 1, 2, 3, 4, 5, 6],
        openTime: '08:00',
        closeTime: '18:00',
        slotIntervalMinutes: 30,
        defaultBookingCutoffMinutes: 60,
        advanceBookingDays: 90,
        blockedDates: [],
        blockedSlots: [],
        seasonalWindows: [
          {
            windowId: 'win_winter_peak',
            label: 'Winter Prime Season',
            startDate: '2026-11-01',
            endDate: '2027-04-15',
            openTime: '08:00',
            closeTime: '17:30',
            priceAdjustmentPct: 0,
          },
        ],
      },
      bookingRequirements: {
        minAge: 16,
        maxAge: 65,
        minParticipants: 1,
        maxParticipants: 10,
        participantsPerUnit: 2,
        unitLabel: 'jet ski',
        fitnessLevel: 'moderate',
        licenseRequired: false,
        idRequired: true,
        dressCode: 'Swimwear recommended under life jacket',
        healthRestrictions: 'Not recommended for pregnant guests or severe back injuries.',
        accessibilityNotes: 'Guests must be able to board from a floating dock.',
        waiverRequired: true,
        confirmationMethod: 'instant',
        bookingCutoffHours: 1,
        customQuestions: ['Do you prefer single or double rider allocation?'],
      },
      cancellationConfig: {
        policyType: 'flexible_24h',
        customHoursBefore: 24,
        refundPctBeforeCutoff: 100,
        refundPctAfterCutoff: 0,
        weatherPolicy: 'Full refund or complimentary reschedule if marine authorities suspend sea departures.',
        rescheduleAllowed: true,
        rescheduleHoursBefore: 12,
        noShowPolicy: 'No refund for missed departures after briefing starts.',
        summary: 'Free cancellation up to 24 hours before departure time (Asia/Dubai).',
      },
      additionalInfo: {
        whatToBring: ['Passport or Emirates ID copy', 'Swimwear & towel', 'Sunscreen & sunglasses strap'],
        notSuitableFor: ['Children under 5 as passengers', 'Drivers under 16 years old', 'Pregnant travelers'],
        knowBeforeYouGo: ['Arrive 15 minutes early for the mandatory safety briefing.'],
        safetyGuidelines: 'Life jackets must remain fastened at all times. Follow the lead guide speed markers.',
        insuranceIncluded: true,
        insuranceSummary: 'Standard marine third-party & equipment liability included.',
        seasonalNotes: 'Morning departures offer the calmest sea conditions for beginners.',
        emergencyContact: '+971 4 000 8800',
        faqs: [
          { question: 'Can two people share one jet ski?', answer: 'Yes — up to 2 riders per jet ski with zero additional ski fee.' },
          { question: 'Do I need a boat license?', answer: 'No license is required; our instructor guides the entire tour.' },
        ],
        addons: [
          {
            addonId: 'add_gopro',
            name: 'GoPro 4K Footage Package',
            description: 'Edited highlight clip delivered via cloud link',
            priceMinor: 12000,
            pricingBasis: 'per_unit',
            optional: true,
            active: true,
          },
          {
            addonId: 'add_transfer',
            name: 'Private Hotel Return Transfer',
            description: 'Round-trip SUV transfer within Dubai',
            priceMinor: 18000,
            pricingBasis: 'per_booking',
            optional: true,
            active: true,
          },
        ],
      },
      categoryConfig: {
        ridersPerVessel: 2,
        swimRequirement: 'Basic comfort in water (life jacket provided)',
        safetyBriefingMinutes: 10,
        lifeJacketsIncluded: true,
        languages: ['English', 'Arabic', 'French', 'Russian'],
        tags: ['jet-ski', 'burj-al-arab', 'dubai-water'],
      },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 4. Three independent bookable options sharing the same 14 jet skis!
    const options: Omit<ActivityOption, 'createdAt' | 'updatedAt'>[] = [
      {
        optionId: `opt_yoush_30_${supplierId.slice(-6)}`,
        activityId: jetSkiActId,
        supplierId,
        supplierOwnerUid: ownerUid,
        name: '30 Minutes – Burj Al Arab',
        description: 'Fast-paced coastal loop to Burj Al Arab with dedicated photo stop.',
        durationMinutes: 30,
        prepMinutes: 10,
        turnaroundMinutes: 15,
        priceMinor: 35000, // AED 350 per jet ski (25% fee = 87.50, net = 262.50)
        pricingModel: 'per_unit',
        participantsPerUnit: 2,
        minParticipants: 1,
        maxParticipants: 10,
        capacityPerDeparture: 28,
        resourceIds: [jetSkiResId],
        unitsRequiredPerBooking: 1,
        availableDays: [0, 1, 2, 3, 4, 5, 6],
        departureTimes: ['09:00', '10:00', '11:00', '13:00', '15:00', '16:30'],
        blockedDates: [],
        bookingCutoffMinutes: 60,
        cancellationPolicy: 'flexible_24h',
        confirmationMethod: 'instant',
        status: 'active',
        sortOrder: 0,
      },
      {
        optionId: `opt_yoush_45_${supplierId.slice(-6)}`,
        activityId: jetSkiActId,
        supplierId,
        supplierOwnerUid: ownerUid,
        name: '45 Minutes – Burj Al Arab & Skyline',
        description: 'Extended ride taking in Burj Al Arab, Sheikh Island, and the Downtown skyline view.',
        durationMinutes: 45,
        prepMinutes: 10,
        turnaroundMinutes: 15,
        priceMinor: 47500, // AED 475 per jet ski
        pricingModel: 'per_unit',
        participantsPerUnit: 2,
        minParticipants: 1,
        maxParticipants: 10,
        capacityPerDeparture: 28,
        resourceIds: [jetSkiResId],
        unitsRequiredPerBooking: 1,
        availableDays: [0, 1, 2, 3, 4, 5, 6],
        departureTimes: ['09:30', '11:00', '14:00', '16:00'],
        blockedDates: [],
        bookingCutoffMinutes: 60,
        cancellationPolicy: 'flexible_24h',
        confirmationMethod: 'instant',
        status: 'active',
        sortOrder: 1,
      },
      {
        optionId: `opt_yoush_60_${supplierId.slice(-6)}`,
        activityId: jetSkiActId,
        supplierId,
        supplierOwnerUid: ownerUid,
        name: '60 Minutes – Burj Al Arab & Atlantis',
        description: 'Signature full coastal route past Burj Al Arab, JBR Lagoon, and Atlantis The Palm.',
        durationMinutes: 60,
        prepMinutes: 10,
        turnaroundMinutes: 15,
        priceMinor: 50000, // AED 500 per jet ski (25% = AED 125 platform, AED 375 supplier!)
        pricingModel: 'per_unit',
        participantsPerUnit: 2,
        minParticipants: 1,
        maxParticipants: 10,
        capacityPerDeparture: 28,
        resourceIds: [jetSkiResId],
        unitsRequiredPerBooking: 1,
        availableDays: [0, 1, 2, 3, 4, 5, 6],
        departureTimes: ['09:00', '10:30', '13:30', '15:30'],
        blockedDates: [],
        bookingCutoffMinutes: 60,
        cancellationPolicy: 'flexible_24h',
        confirmationMethod: 'instant',
        status: 'active',
        sortOrder: 2,
      },
    ];

    const b = writeBatch(db);
    for (const o of options) {
      b.set(doc(db, 'activityOptions', o.optionId), {
        ...o,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    b.set(doc(db, 'activityMedia', `med_yoush_1_${supplierId.slice(-6)}`), {
      mediaId: `med_yoush_1_${supplierId.slice(-6)}`,
      activityId: jetSkiActId,
      supplierId,
      supplierOwnerUid: ownerUid,
      type: 'image',
      url: GENERATED_IMAGES.dhowCruise,
      caption: 'Dubai waterfront departures from Umm Suqeim Harbour',
      altText: 'Dubai coastline boat and water tour',
      isFeatured: true,
      sortOrder: 0,
      source: 'url',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    b.set(doc(db, 'activityMedia', `med_yoush_2_${supplierId.slice(-6)}`), {
      mediaId: `med_yoush_2_${supplierId.slice(-6)}`,
      activityId: jetSkiActId,
      supplierId,
      supplierOwnerUid: ownerUid,
      type: 'image',
      url: GENERATED_IMAGES.dubaiSkyline,
      caption: 'Golden-hour skyline views along the route',
      altText: 'Dubai skyline at sunset',
      isFeatured: false,
      sortOrder: 1,
      source: 'url',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    b.set(doc(db, 'activityRevisions', `rev_yoush_1_${supplierId.slice(-6)}`), {
      revisionId: `rev_yoush_1_${supplierId.slice(-6)}`,
      activityId: jetSkiActId,
      supplierId,
      supplierOwnerUid: ownerUid,
      revisionNumber: 1,
      action: isAdminSeed ? 'published' : 'submitted',
      feedback: isAdminSeed
        ? 'Approved Yoush Watersports Jet Ski Tour Dubai with 14 shared jet skis.'
        : 'Submitted Yoush Watersports Jet Ski Tour Dubai for admin review.',
      actorUid: user.uid,
      actorEmail: user.email || '',
      actorRole: revisionActorRole,
      snapshotSummary: 'Jet Ski Tour Dubai · 30/45/60m options · 14 shared jet skis · 25% commission',
      createdAt: serverTimestamp(),
    });

    // 5. Add anchor availabilitySlot per option so Firestore booking rules pass for ANY date/time
    for (const o of options) {
      const anchorId = `opt_${o.optionId}_anchor`;
      const tomorrow = new Date();
      tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
      const dLabel = tomorrow.toISOString().slice(0, 10);
      const tLabel = o.departureTimes[0] || '09:00';
      b.set(doc(db, 'availabilitySlots', anchorId), {
        slotId: anchorId,
        activityId: jetSkiActId,
        optionId: o.optionId,
        supplierId,
        supplierOwnerUid: ownerUid,
        dateLabel: dLabel,
        timeLabel: tLabel,
        startUtc: `${dLabel}T${tLabel}:00+04:00`,
        timezone: 'Asia/Dubai',
        capacityTotal: 28,
        capacityHeld: 0,
        capacityBooked: 0,
        priceMinor: o.priceMinor,
        currency: 'AED',
        status: 'active',
        version: 0,
        updatedAt: serverTimestamp(),
      });
    }

    // 6. Add a second-category test activity (Desert Safari 4x4 fleet) to prove category flexibility
    const suvResId = `res_yoush_4x4_${supplierId.slice(-6)}`;
    b.set(doc(db, 'inventoryResources', suvResId), {
      resourceId: suvResId,
      supplierId,
      supplierOwnerUid: ownerUid,
      name: 'Desert Land Cruiser 4x4 Fleet',
      resourceType: 'vehicle',
      totalQuantity: 6,
      maxOccupancyPerUnit: 6,
      defaultPrepMinutes: 15,
      defaultTurnaroundMinutes: 30,
      status: 'active',
      notes: '6 shared 4x4 vehicles (max 6 seats each) for morning & sunset desert safaris.',
      maintenanceBlocks: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const safariActId = `act_desert_4x4_${supplierId.slice(-6)}`;
    const safariOptId = `opt_safari_sunset_${supplierId.slice(-6)}`;
    // Write safari activity BEFORE committing its option/anchor batch so Firestore exists() passes
    await setDoc(doc(db, 'activities', safariActId), {
      activityId: safariActId,
      supplierId,
      supplierOwnerUid: ownerUid,
      supplierName,
      title: 'Private Red Dunes 4x4 Safari',
      subtitle: 'Vehicle-allocated dune drive with sunset lookout & camp dinner',
      description: 'Cross-category test listing using shared 4x4 vehicles (6 seats per SUV) instead of jet skis.',
      highlights: ['Private or shared Land Cruiser', 'Sunset ridge stop', 'Camp dinner option'],
      inclusions: ['Hotel pickup in Dubai', 'Certified desert driver', 'Refreshments'],
      exclusions: ['Quad bike rentals'],
      destination: 'Dubai',
      category: 'Desert',
      durationLabel: '4–6 hours',
      meetingPoint: 'Dubai hotel lobby pickup',
      cancellationPolicy: 'moderate_48h',
      basePriceMinor: 85000,
      currency: 'AED',
      imageUrl: GENERATED_IMAGES.desertHero,
      timezone: 'Asia/Dubai',
      status: activityStatus,
      primaryPricingModel: 'per_unit',
      commissionBps,
      completionPct: 92,
      revisionNumber: 1,
      featuredResourceIds: [suvResId],
      categoryConfig: {
        vehicleType: 'Toyota Land Cruiser 4x4',
        seatsPerVehicle: 6,
        duneBashingIntensity: 'moderate',
      },
      bookingRequirements: {
        minAge: 4,
        minParticipants: 1,
        maxParticipants: 18,
        participantsPerUnit: 6,
        unitLabel: '4x4 vehicle',
        fitnessLevel: 'easy',
        licenseRequired: false,
        idRequired: false,
        waiverRequired: true,
        confirmationMethod: 'instant',
        bookingCutoffHours: 12,
        customQuestions: [],
      },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    b.set(doc(db, 'activityOptions', safariOptId), {
      optionId: safariOptId,
      activityId: safariActId,
      supplierId,
      supplierOwnerUid: ownerUid,
      name: 'Sunset Dune Drive (Private SUV)',
      description: 'Up to 6 seats per Land Cruiser 4x4.',
      durationMinutes: 240,
      prepMinutes: 15,
      turnaroundMinutes: 30,
      priceMinor: 85000,
      pricingModel: 'per_unit',
      participantsPerUnit: 6,
      minParticipants: 1,
      maxParticipants: 18,
      capacityPerDeparture: 36,
      resourceIds: [suvResId],
      unitsRequiredPerBooking: 1,
      availableDays: [0, 1, 2, 3, 4, 5, 6],
      departureTimes: ['15:00', '16:00'],
      blockedDates: [],
      bookingCutoffMinutes: 720,
      cancellationPolicy: 'moderate_48h',
      confirmationMethod: 'instant',
      status: 'active',
      sortOrder: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const safariAnchorId = `opt_${safariOptId}_anchor`;
    const tomorrowSafari = new Date();
    tomorrowSafari.setUTCDate(tomorrowSafari.getUTCDate() + 1);
    const safariDate = tomorrowSafari.toISOString().slice(0, 10);
    b.set(doc(db, 'availabilitySlots', safariAnchorId), {
      slotId: safariAnchorId,
      activityId: safariActId,
      optionId: safariOptId,
      supplierId,
      supplierOwnerUid: ownerUid,
      dateLabel: safariDate,
      timeLabel: '15:00',
      startUtc: `${safariDate}T15:00:00+04:00`,
      timezone: 'Asia/Dubai',
      capacityTotal: 36,
      capacityHeld: 0,
      capacityBooked: 0,
      priceMinor: 85000,
      currency: 'AED',
      status: 'active',
      version: 0,
      updatedAt: serverTimestamp(),
    });

    await b.commit();
    return isAdminSeed
      ? 'Created & published Yoush Watersports test setup: Jet Ski Tour Dubai (30/45/60m options, 14 shared jet skis, 2 riders/ski, 25% fee) + Private Red Dunes 4x4 Safari (6 shared SUVs, 6 seats/SUV).'
      : 'Created Yoush Watersports test listings (Pending Review for admin approval): Jet Ski Tour Dubai (30/45/60m, 14 shared jet skis) + Private Red Dunes 4x4 Safari (6 shared SUVs).';
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'yoush-test-seed');
  }
}

export { formatDurationMinutes, calculateOptionPriceBreakdown, calculateUnitsRequired };
