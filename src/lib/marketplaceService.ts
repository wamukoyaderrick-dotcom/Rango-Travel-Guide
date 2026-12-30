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
  ActivityRecord,
  AdminInvite,
  AdminRecord,
  AdminRole,
  AuditEvent,
  AvailabilitySlot,
  BookingRecord,
  CommissionRule,
  InventoryHold,
  LedgerEntry,
  NotificationRecord,
  RefundRecord,
  SettlementRecord,
  SupplierRecord,
  TicketRecord,
} from '../types';
import {
  auth,
  db,
  DEFAULT_COMMISSION_BPS,
  DEFAULT_SETTLEMENT_THRESHOLD_MINOR,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  calculateRefundMinor,
  formatAed,
  generateBookingRef,
  maskEmailAddress,
  randomId,
} from './format';
import { buildDemoSlots, buildDemoSuppliers, DEMO_ACTIVITIES } from './seedData';

const HOLD_DURATION_MS = 15 * 60 * 1000;

async function getBearerToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in first.');
  return user.getIdToken();
}

export async function fetchApprovedActivities(): Promise<ActivityRecord[]> {
  try {
    const q = query(
      collection(db, 'activities'),
      where('status', 'in', ['approved', 'published']),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ActivityRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'activities');
  }
}

export async function fetchSlotsForActivity(activityId: string): Promise<AvailabilitySlot[]> {
  try {
    const q = query(
      collection(db, 'availabilitySlots'),
      where('activityId', '==', activityId),
      where('status', '==', 'active'),
      limit(40),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as AvailabilitySlot)
      .sort((a, b) => a.startUtc.localeCompare(b.startUtc));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'availabilitySlots');
  }
}

export async function fetchGlobalCommissionRule(): Promise<CommissionRule | null> {
  try {
    const snap = await getDoc(doc(db, 'commissionRules', 'default'));
    return snap.exists() ? (snap.data() as CommissionRule) : null;
  } catch {
    return null;
  }
}

export async function createInventoryHold(params: {
  slotId: string;
  activityId: string;
  quantity: number;
}): Promise<InventoryHold> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in to reserve a time slot.');
  const holdId = randomId('hold', 10);
  const slotRef = doc(db, 'availabilitySlots', params.slotId);
  const holdRef = doc(db, 'inventoryHolds', holdId);
  const expiresAtMs = Date.now() + HOLD_DURATION_MS;

  try {
    await runTransaction(db, async (tx) => {
      const slotSnap = await tx.get(slotRef);
      if (!slotSnap.exists()) throw new Error('Selected slot is no longer available.');
      const slot = slotSnap.data() as AvailabilitySlot;
      if (slot.status !== 'active') throw new Error('This slot is closed.');
      const available = slot.capacityTotal - slot.capacityHeld - slot.capacityBooked;
      if (available < params.quantity) {
        throw new Error(`Only ${available} spot(s) remaining for this time slot.`);
      }

      tx.update(slotRef, {
        capacityHeld: slot.capacityHeld + params.quantity,
        version: slot.version + 1,
        updatedAt: serverTimestamp(),
      });

      tx.set(holdRef, {
        holdId,
        slotId: params.slotId,
        activityId: params.activityId,
        customerUid: user.uid,
        quantity: params.quantity,
        expiresAtMs,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    return {
      holdId,
      slotId: params.slotId,
      activityId: params.activityId,
      customerUid: user.uid,
      quantity: params.quantity,
      expiresAtMs,
      status: 'active',
    };
  } catch (error) {
    if (error instanceof Error && (error.message.includes('remaining') || error.message.includes('closed') || error.message.includes('no longer'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, 'inventoryHolds');
  }
}

export async function releaseInventoryHold(hold: InventoryHold): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const slotRef = doc(db, 'availabilitySlots', hold.slotId);
  const holdRef = doc(db, 'inventoryHolds', hold.holdId);

  try {
    await runTransaction(db, async (tx) => {
      const holdSnap = await tx.get(holdRef);
      if (!holdSnap.exists()) return;
      const currentHold = holdSnap.data() as InventoryHold;
      if (currentHold.status !== 'active') return;

      const slotSnap = await tx.get(slotRef);
      if (slotSnap.exists()) {
        const slot = slotSnap.data() as AvailabilitySlot;
        tx.update(slotRef, {
          capacityHeld: Math.max(0, slot.capacityHeld - currentHold.quantity),
          version: slot.version + 1,
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(holdRef, {
        status: 'released',
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `inventoryHolds/${hold.holdId}`);
  }
}

export async function confirmSandboxBooking(params: {
  activity: ActivityRecord;
  slot: AvailabilitySlot;
  hold: InventoryHold;
  packageName: string;
  unitPriceMinor: number;
  leadName: string;
  leadEmail: string;
  leadPhone: string;
  idempotencyKey: string;
}): Promise<{ booking: BookingRecord; ticket: TicketRecord; paymentRef: string; qrSignature: string }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in to complete checkout.');
  if (Date.now() > params.hold.expiresAtMs) {
    await releaseInventoryHold(params.hold);
    throw new Error('Your 15-minute slot hold has expired. Please select a slot again.');
  }

  const rule = await fetchGlobalCommissionRule();
  const commissionBps = rule?.defaultCommissionBps ?? DEFAULT_COMMISSION_BPS;
  const vatBps = rule?.vatBps ?? 0;

  // Call Express server to verify sandbox payment intent idempotently
  const token = await getBearerToken();
  const intentRes = await fetch('/api/payments/sandbox-intent', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      idempotencyKey: params.idempotencyKey,
      unitPriceMinor: params.unitPriceMinor,
      participantCount: params.hold.quantity,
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
    status: 'sandbox_paid';
  };

  const bookingId = randomId('bkg', 10);
  const ticketId = randomId('tkt', 12);
  const bookingRef = generateBookingRef();

  // Sign QR ticket token on server using HMAC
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

  const slotRef = doc(db, 'availabilitySlots', params.slot.slotId);
  const holdRef = doc(db, 'inventoryHolds', params.hold.holdId);
  const bookingDocRef = doc(db, 'bookings', bookingId);
  const ticketDocRef = doc(db, 'tickets', ticketId);
  const ledgerGrossRef = doc(db, 'ledgerEntries', randomId('ldg', 10));
  const ledgerCommRef = doc(db, 'ledgerEntries', randomId('ldg', 10));
  const notifCustRef = doc(db, 'notifications', randomId('ntf', 10));
  const notifSupRef = doc(db, 'notifications', randomId('ntf', 10));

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
    packageName: params.packageName,
    slotId: params.slot.slotId,
    holdId: params.hold.holdId,
    slotDateLabel: params.slot.dateLabel,
    slotTimeLabel: params.slot.timeLabel,
    timezone: 'Asia/Dubai',
    cancellationPolicy: params.activity.cancellationPolicy,
    participantCount: params.hold.quantity,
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

  const ticketData: Omit<TicketRecord, 'createdAt' | 'updatedAt'> = {
    ticketId,
    bookingId,
    bookingRef,
    customerUid: user.uid,
    supplierId: params.activity.supplierId,
    supplierOwnerUid: params.activity.supplierOwnerUid,
    supplierName: params.activity.supplierName,
    activityTitle: params.activity.title,
    destination: params.activity.destination,
    slotDateLabel: params.slot.dateLabel,
    slotTimeLabel: params.slot.timeLabel,
    timezone: 'Asia/Dubai',
    participantCount: params.hold.quantity,
    status: 'valid',
  };

  try {
    await runTransaction(db, async (tx) => {
      const slotSnap = await tx.get(slotRef);
      const holdSnap = await tx.get(holdRef);
      if (!slotSnap.exists() || !holdSnap.exists()) {
        throw new Error('Slot reservation could not be verified.');
      }
      const latestSlot = slotSnap.data() as AvailabilitySlot;
      const latestHold = holdSnap.data() as InventoryHold;
      if (latestHold.status !== 'active') {
        throw new Error('This reservation was already processed or released.');
      }

      const nextHeld = Math.max(0, latestSlot.capacityHeld - latestHold.quantity);
      const nextBooked = latestSlot.capacityBooked + latestHold.quantity;
      if (nextHeld + nextBooked > latestSlot.capacityTotal) {
        throw new Error('Insufficient remaining capacity for this time slot.');
      }

      tx.update(slotRef, {
        capacityHeld: nextHeld,
        capacityBooked: nextBooked,
        version: latestSlot.version + 1,
        updatedAt: serverTimestamp(),
      });
      tx.update(holdRef, {
        status: 'converted',
        updatedAt: serverTimestamp(),
      });
      tx.set(ticketDocRef, {
        ...ticketData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tx.set(bookingDocRef, {
        ...bookingData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tx.set(ledgerGrossRef, {
        entryId: ledgerGrossRef.id,
        bookingId,
        bookingRef,
        supplierId: params.activity.supplierId,
        supplierOwnerUid: params.activity.supplierOwnerUid,
        entryType: 'booking_gross',
        amountMinor: payment.grossMinor,
        currency: 'AED',
        note: `Sandbox booking ${bookingRef} (${payment.paymentRef})`,
        createdByUid: user.uid,
        createdAt: serverTimestamp(),
      });
      tx.set(ledgerCommRef, {
        entryId: ledgerCommRef.id,
        bookingId,
        bookingRef,
        supplierId: params.activity.supplierId,
        supplierOwnerUid: params.activity.supplierOwnerUid,
        entryType: 'commission_fee',
        amountMinor: payment.commissionMinor,
        currency: 'AED',
        note: `Marketplace commission ${(commissionBps / 100).toFixed(0)}% on ${bookingRef}`,
        createdByUid: user.uid,
        createdAt: serverTimestamp(),
      });
      tx.set(notifCustRef, {
        notificationId: notifCustRef.id,
        recipientUid: user.uid,
        recipientRole: 'customer',
        recipientMasked: maskEmailAddress(params.leadEmail),
        type: 'booking_ticket',
        subject: `Ticket Confirmed (${bookingRef}) — ${params.activity.title}`,
        bodyPreview: `Your sandbox booking for ${params.hold.quantity} guest(s) on ${params.slot.dateLabel} at ${params.slot.timeLabel} (Asia/Dubai) is confirmed. Total: ${formatAed(payment.grossMinor)} (all taxes & fees included). Ticket ID: ${ticketId}.`,
        deliveryStatus: 'logged_sandbox',
        retryCount: 0,
        relatedRef: bookingRef,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tx.set(notifSupRef, {
        notificationId: notifSupRef.id,
        recipientUid: params.activity.supplierOwnerUid,
        recipientRole: 'supplier',
        recipientMasked: `supplier:${params.activity.supplierId}`,
        type: 'supplier_booking_alert',
        subject: `New Booking (${bookingRef}) — ${params.hold.quantity} guest(s)`,
        bodyPreview: `${params.activity.title} on ${params.slot.dateLabel} ${params.slot.timeLabel} (Asia/Dubai). Gross: ${formatAed(payment.grossMinor)}. Net after commission: ${formatAed(payment.supplierNetMinor)}.`,
        deliveryStatus: 'logged_sandbox',
        retryCount: 0,
        relatedRef: bookingRef,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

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
          text: `Hello ${params.leadName.trim()},\n\nYour reservation is confirmed.\nReference: ${bookingRef}\nExperience: ${params.activity.title} (${params.packageName})\nDate & Time: ${params.slot.dateLabel} at ${params.slot.timeLabel} (Asia/Dubai)\nGuests: ${params.hold.quantity}\nTotal Paid (all taxes & fees included): ${formatAed(payment.grossMinor)}\nTicket ID: ${ticketId}`,
        }),
      }).catch(() => undefined);
    }

    return {
      booking: bookingData,
      ticket: ticketData,
      paymentRef: payment.paymentRef,
      qrSignature,
    };
  } catch (error) {
    if (error instanceof Error && (error.message.includes('reservation') || error.message.includes('Insufficient'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, 'bookings');
  }
}

export async function fetchCustomerBookings(uid: string): Promise<BookingRecord[]> {
  try {
    const q = query(collection(db, 'bookings'), where('customerUid', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as BookingRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'bookings');
  }
}

export async function cancelCustomerBooking(booking: BookingRecord, reason: string): Promise<number> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const refundMinor = calculateRefundMinor(booking.grossMinor, booking.cancellationPolicy);
  const bookingRef = doc(db, 'bookings', booking.bookingId);
  const ticketRef = doc(db, 'tickets', booking.ticketId);
  const slotRef = doc(db, 'availabilitySlots', booking.slotId);
  const refundRef = doc(db, 'refunds', randomId('rfd', 10));
  const ledgerRef = doc(db, 'ledgerEntries', randomId('ldg', 10));
  const notifCustRef = doc(db, 'notifications', randomId('ntf', 10));
  const notifSupRef = doc(db, 'notifications', randomId('ntf', 10));

  try {
    await runTransaction(db, async (tx) => {
      const bSnap = await tx.get(bookingRef);
      if (!bSnap.exists()) throw new Error('Booking not found.');
      const current = bSnap.data() as BookingRecord;
      if (current.status !== 'confirmed') throw new Error('Only confirmed bookings can be cancelled.');

      const slotSnap = await tx.get(slotRef);
      if (slotSnap.exists()) {
        const slot = slotSnap.data() as AvailabilitySlot;
        tx.update(slotRef, {
          capacityBooked: Math.max(0, slot.capacityBooked - current.participantCount),
          version: slot.version + 1,
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(bookingRef, {
        status: 'cancelled',
        paymentStatus: refundMinor > 0 ? 'refund_pending' : 'sandbox_paid',
        refundMinor,
        updatedAt: serverTimestamp(),
      });
      tx.update(ticketRef, {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      });

      if (refundMinor > 0) {
        tx.set(refundRef, {
          refundId: refundRef.id,
          bookingId: current.bookingId,
          bookingRef: current.bookingRef,
          customerUid: user.uid,
          supplierId: current.supplierId,
          supplierOwnerUid: current.supplierOwnerUid,
          amountMinor: refundMinor,
          currency: 'AED',
          reason: reason.trim().slice(0, 380) || 'Customer requested cancellation',
          status: 'requested',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        tx.set(ledgerRef, {
          entryId: ledgerRef.id,
          bookingId: current.bookingId,
          bookingRef: current.bookingRef,
          supplierId: current.supplierId,
          supplierOwnerUid: current.supplierOwnerUid,
          entryType: 'refund_debit',
          amountMinor: refundMinor,
          currency: 'AED',
          note: `Cancellation refund requested for ${current.bookingRef}`,
          createdByUid: user.uid,
          createdAt: serverTimestamp(),
        });
      }

      tx.set(notifCustRef, {
        notificationId: notifCustRef.id,
        recipientUid: user.uid,
        recipientRole: 'customer',
        recipientMasked: maskEmailAddress(current.leadEmail),
        type: 'cancellation_customer',
        subject: `Cancellation Confirmed (${current.bookingRef})`,
        bodyPreview: `Your booking for ${current.activityTitle} has been cancelled. Eligible refund under policy: ${formatAed(refundMinor)}.`,
        deliveryStatus: 'logged_sandbox',
        retryCount: 0,
        relatedRef: current.bookingRef,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tx.set(notifSupRef, {
        notificationId: notifSupRef.id,
        recipientUid: current.supplierOwnerUid,
        recipientRole: 'supplier',
        recipientMasked: `supplier:${current.supplierId}`,
        type: 'cancellation_supplier',
        subject: `Booking Cancelled (${current.bookingRef}) — ${current.participantCount} spot(s) released`,
        bodyPreview: `${current.activityTitle} on ${current.slotDateLabel} ${current.slotTimeLabel} was cancelled by the guest. Inventory has been returned to active capacity.`,
        deliveryStatus: 'logged_sandbox',
        retryCount: 0,
        relatedRef: current.bookingRef,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    return refundMinor;
  } catch (error) {
    if (error instanceof Error && (error.message.includes('not found') || error.message.includes('confirmed'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `bookings/${booking.bookingId}`);
  }
}

export async function lookupPublicTicket(ticketId: string): Promise<TicketRecord | null> {
  const clean = ticketId.trim();
  if (!/^[a-zA-Z0-9_-]{12,128}$/.test(clean)) return null;
  try {
    const snap = await getDoc(doc(db, 'tickets', clean));
    return snap.exists() ? (snap.data() as TicketRecord) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `tickets/${clean}`);
  }
}

export async function supplierCheckInTicket(ticket: TicketRecord): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'tickets', ticket.ticketId), {
      status: 'checked_in',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'bookings', ticket.bookingId), {
      status: 'checked_in',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tickets/${ticket.ticketId}`);
  }
}

// ---------------------------------------------------------------------------
// Supplier Portal Functions
// ---------------------------------------------------------------------------
export async function fetchSupplierByOwner(ownerUid: string): Promise<SupplierRecord | null> {
  try {
    const q = query(collection(db, 'suppliers'), where('ownerUid', '==', ownerUid), limit(1));
    const snap = await getDocs(q);
    return snap.empty ? null : (snap.docs[0].data() as SupplierRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'suppliers');
  }
}

export async function applyAsSupplier(payload: {
  businessName: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  emirate: SupplierRecord['emirate'];
  tradeLicenseRef: string;
  description: string;
}): Promise<SupplierRecord> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const supplierId = randomId('sup', 8);
  const record: Omit<SupplierRecord, 'createdAt' | 'updatedAt'> = {
    supplierId,
    ownerUid: user.uid,
    businessName: payload.businessName.trim(),
    contactName: payload.contactName.trim(),
    contactEmail: payload.contactEmail.trim(),
    contactPhone: payload.contactPhone.trim(),
    emirate: payload.emirate,
    tradeLicenseRef: payload.tradeLicenseRef.trim(),
    description: payload.description.trim(),
    status: 'pending',
    commissionBps: DEFAULT_COMMISSION_BPS,
  };
  try {
    await setDoc(doc(db, 'suppliers', supplierId), {
      ...record,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return record;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `suppliers/${supplierId}`);
  }
}

export async function fetchSupplierPortalData(ownerUid: string): Promise<{
  activities: ActivityRecord[];
  slots: AvailabilitySlot[];
  bookings: BookingRecord[];
  ledger: LedgerEntry[];
  settlements: SettlementRecord[];
  notifications: NotificationRecord[];
}> {
  try {
    const [actSnap, slotSnap, bkgSnap, ldgSnap, setSnap, ntfSnap] = await Promise.all([
      getDocs(query(collection(db, 'activities'), where('supplierOwnerUid', '==', ownerUid), limit(50))),
      getDocs(query(collection(db, 'availabilitySlots'), where('supplierOwnerUid', '==', ownerUid), limit(80))),
      getDocs(query(collection(db, 'bookings'), where('supplierOwnerUid', '==', ownerUid), limit(80))),
      getDocs(query(collection(db, 'ledgerEntries'), where('supplierOwnerUid', '==', ownerUid), limit(100))),
      getDocs(query(collection(db, 'settlements'), where('supplierOwnerUid', '==', ownerUid), limit(40))),
      getDocs(query(collection(db, 'notifications'), where('recipientUid', '==', ownerUid), limit(40))),
    ]);
    return {
      activities: actSnap.docs.map((d) => d.data() as ActivityRecord),
      slots: slotSnap.docs.map((d) => d.data() as AvailabilitySlot),
      bookings: bkgSnap.docs.map((d) => d.data() as BookingRecord),
      ledger: ldgSnap.docs.map((d) => d.data() as LedgerEntry),
      settlements: setSnap.docs.map((d) => d.data() as SettlementRecord),
      notifications: ntfSnap.docs.map((d) => d.data() as NotificationRecord),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'supplier-portal');
  }
}

export async function createSupplierActivity(
  supplier: SupplierRecord,
  payload: {
    title: string;
    subtitle: string;
    description: string;
    destination: ActivityRecord['destination'];
    category: ActivityRecord['category'];
    durationLabel: string;
    meetingPoint: string;
    cancellationPolicy: ActivityRecord['cancellationPolicy'];
    basePriceMinor: number;
    imageUrl: string;
    inclusions: string[];
    initialSlot?: {
      dateLabel: string;
      timeLabel: string;
      capacityTotal: number;
    };
  },
): Promise<ActivityRecord> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const activityId = randomId('act', 8);
  const record: Omit<ActivityRecord, 'createdAt' | 'updatedAt'> = {
    activityId,
    supplierId: supplier.supplierId,
    supplierOwnerUid: user.uid,
    supplierName: supplier.businessName,
    title: payload.title.trim(),
    subtitle: payload.subtitle.trim(),
    description: payload.description.trim(),
    destination: payload.destination,
    category: payload.category,
    durationLabel: payload.durationLabel.trim(),
    meetingPoint: payload.meetingPoint.trim(),
    cancellationPolicy: payload.cancellationPolicy,
    basePriceMinor: payload.basePriceMinor,
    currency: 'AED',
    imageUrl: payload.imageUrl.trim(),
    inclusions: payload.inclusions.slice(0, 12),
    packages: [{ name: 'Standard Experience', description: 'Base package', priceMultiplierPct: 100 }],
    timezone: 'Asia/Dubai',
    status: 'pending_review',
  };
  try {
    await setDoc(doc(db, 'activities', activityId), {
      ...record,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (payload.initialSlot?.dateLabel && payload.initialSlot?.timeLabel) {
      const slotId = randomId('slot', 8);
      await setDoc(doc(db, 'availabilitySlots', slotId), {
        slotId,
        activityId,
        supplierId: supplier.supplierId,
        supplierOwnerUid: user.uid,
        dateLabel: payload.initialSlot.dateLabel,
        timeLabel: payload.initialSlot.timeLabel,
        startUtc: `${payload.initialSlot.dateLabel}T${payload.initialSlot.timeLabel}:00+04:00`,
        timezone: 'Asia/Dubai',
        capacityTotal: Math.max(1, Math.min(500, payload.initialSlot.capacityTotal || 10)),
        capacityHeld: 0,
        capacityBooked: 0,
        priceMinor: payload.basePriceMinor,
        currency: 'AED',
        status: 'active',
        version: 0,
        updatedAt: serverTimestamp(),
      });
    }
    return record;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `activities/${activityId}`);
  }
}

export async function createAvailabilitySlot(params: {
  activity: ActivityRecord;
  dateLabel: string;
  timeLabel: string;
  capacityTotal: number;
  priceMinor: number;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const slotId = randomId('slot', 8);
  try {
    await setDoc(doc(db, 'availabilitySlots', slotId), {
      slotId,
      activityId: params.activity.activityId,
      supplierId: params.activity.supplierId,
      supplierOwnerUid: user.uid,
      dateLabel: params.dateLabel,
      timeLabel: params.timeLabel,
      startUtc: `${params.dateLabel}T${params.timeLabel}:00+04:00`,
      timezone: 'Asia/Dubai',
      capacityTotal: params.capacityTotal,
      capacityHeld: 0,
      capacityBooked: 0,
      priceMinor: params.priceMinor,
      currency: 'AED',
      status: 'active',
      version: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `availabilitySlots/${slotId}`);
  }
}

export async function createRecurringAvailabilitySlots(params: {
  activity: ActivityRecord;
  startDate: string;
  daysCount: number;
  timeLabel: string;
  capacityTotal: number;
  priceMinor: number;
}): Promise<number> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const count = Math.max(1, Math.min(14, Math.floor(params.daysCount)));
  const start = new Date(`${params.startDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime())) throw new Error('Choose a valid start date.');
  try {
    const batch = writeBatch(db);
    for (let i = 0; i < count; i += 1) {
      const d = new Date(start.getTime());
      d.setUTCDate(d.getUTCDate() + i);
      const dateLabel = d.toISOString().slice(0, 10);
      const slotId = randomId('slot', 8);
      batch.set(doc(db, 'availabilitySlots', slotId), {
        slotId,
        activityId: params.activity.activityId,
        supplierId: params.activity.supplierId,
        supplierOwnerUid: user.uid,
        dateLabel,
        timeLabel: params.timeLabel,
        startUtc: `${dateLabel}T${params.timeLabel}:00+04:00`,
        timezone: 'Asia/Dubai',
        capacityTotal: params.capacityTotal,
        capacityHeld: 0,
        capacityBooked: 0,
        priceMinor: params.priceMinor,
        currency: 'AED',
        status: 'active',
        version: 0,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return count;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'availabilitySlots');
  }
}

export async function updateAvailabilitySlotStatus(
  slot: AvailabilitySlot,
  status: 'active' | 'closed',
): Promise<void> {
  try {
    await updateDoc(doc(db, 'availabilitySlots', slot.slotId), {
      status,
      version: slot.version + 1,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `availabilitySlots/${slot.slotId}`);
  }
}

export async function requestSupplierSettlement(params: {
  supplier: SupplierRecord;
  grossEligibleMinor: number;
  commissionMinor: number;
  refundsMinor: number;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  if (params.grossEligibleMinor < DEFAULT_SETTLEMENT_THRESHOLD_MINOR) {
    throw new Error('Settlement requests unlock once gross eligible sales reach AED 5,000.00.');
  }
  const settlementId = randomId('stl', 8);
  const netPayableMinor = Math.max(
    0,
    params.grossEligibleMinor - params.commissionMinor - params.refundsMinor,
  );
  try {
    await setDoc(doc(db, 'settlements', settlementId), {
      settlementId,
      supplierId: params.supplier.supplierId,
      supplierOwnerUid: user.uid,
      supplierName: params.supplier.businessName,
      grossEligibleMinor: params.grossEligibleMinor,
      commissionMinor: params.commissionMinor,
      refundsMinor: params.refundsMinor,
      netPayableMinor,
      currency: 'AED',
      status: 'requested',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `settlements/${settlementId}`);
  }
}

// ---------------------------------------------------------------------------
// Admin Portal Functions
// ---------------------------------------------------------------------------
export async function logAuditEvent(params: {
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) return;
  const eventId = randomId('aud', 10);
  try {
    await setDoc(doc(db, 'auditEvents', eventId), {
      eventId,
      actorUid: user.uid,
      actorEmail: user.email,
      action: params.action.slice(0, 100),
      targetType: params.targetType.slice(0, 60),
      targetId: params.targetId.slice(0, 128),
      summary: params.summary.slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking fallback handled gracefully
  }
}

export async function fetchAdminDashboardData(): Promise<{
  suppliers: SupplierRecord[];
  activities: ActivityRecord[];
  bookings: BookingRecord[];
  refunds: RefundRecord[];
  settlements: SettlementRecord[];
  ledger: LedgerEntry[];
  notifications: NotificationRecord[];
  auditEvents: AuditEvent[];
  invites: AdminInvite[];
  admins: AdminRecord[];
  commissionRule: CommissionRule | null;
}> {
  try {
    const [supS, actS, bkgS, rfdS, stlS, ldgS, ntfS, audS, invS, admS, ruleS] = await Promise.all([
      getDocs(query(collection(db, 'suppliers'), limit(60))),
      getDocs(query(collection(db, 'activities'), limit(60))),
      getDocs(query(collection(db, 'bookings'), limit(100))),
      getDocs(query(collection(db, 'refunds'), limit(60))),
      getDocs(query(collection(db, 'settlements'), limit(60))),
      getDocs(query(collection(db, 'ledgerEntries'), limit(120))),
      getDocs(query(collection(db, 'notifications'), limit(80))),
      getDocs(query(collection(db, 'auditEvents'), limit(80))),
      getDocs(query(collection(db, 'adminInvites'), limit(40))),
      getDocs(query(collection(db, 'admins'), limit(40))),
      getDoc(doc(db, 'commissionRules', 'default')),
    ]);

    return {
      suppliers: supS.docs.map((d) => d.data() as SupplierRecord),
      activities: actS.docs.map((d) => d.data() as ActivityRecord),
      bookings: bkgS.docs.map((d) => d.data() as BookingRecord),
      refunds: rfdS.docs.map((d) => d.data() as RefundRecord),
      settlements: stlS.docs.map((d) => d.data() as SettlementRecord),
      ledger: ldgS.docs.map((d) => d.data() as LedgerEntry),
      notifications: ntfS.docs.map((d) => d.data() as NotificationRecord),
      auditEvents: audS.docs.map((d) => d.data() as AuditEvent),
      invites: invS.docs.map((d) => d.data() as AdminInvite),
      admins: admS.docs.map((d) => d.data() as AdminRecord),
      commissionRule: ruleS.exists() ? (ruleS.data() as CommissionRule) : null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin-portal');
  }
}

export async function adminUpdateSupplierStatus(
  supplier: SupplierRecord,
  status: SupplierRecord['status'],
  commissionBps: number,
  adminNote: string,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'suppliers', supplier.supplierId), {
      status,
      commissionBps,
      adminNote: adminNote.slice(0, 480),
      updatedAt: serverTimestamp(),
    });
    const ntfRef = doc(db, 'notifications', randomId('ntf', 8));
    await setDoc(ntfRef, {
      notificationId: ntfRef.id,
      recipientUid: supplier.ownerUid,
      recipientRole: 'supplier',
      recipientMasked: maskEmailAddress(supplier.contactEmail),
      type: 'supplier_status',
      subject: `Supplier Application Update — ${status.toUpperCase()}`,
      bodyPreview: `Your supplier profile (${supplier.businessName}) is now ${status}. Commission rate: ${(commissionBps / 100).toFixed(0)}%.`,
      deliveryStatus: 'logged_sandbox',
      retryCount: 0,
      relatedRef: supplier.supplierId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      action: `supplier_${status}`,
      targetType: 'supplier',
      targetId: supplier.supplierId,
      summary: `Set ${supplier.businessName} to ${status} (${(commissionBps / 100).toFixed(0)}% commission).`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `suppliers/${supplier.supplierId}`);
  }
}

export async function adminUpdateActivityStatus(
  activity: ActivityRecord,
  status: ActivityRecord['status'],
): Promise<void> {
  try {
    await updateDoc(doc(db, 'activities', activity.activityId), {
      status,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      action: `activity_${status}`,
      targetType: 'activity',
      targetId: activity.activityId,
      summary: `Updated "${activity.title}" status to ${status}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `activities/${activity.activityId}`);
  }
}

export async function adminUpdateRefundStatus(
  refund: RefundRecord,
  status: RefundRecord['status'],
): Promise<void> {
  try {
    await updateDoc(doc(db, 'refunds', refund.refundId), {
      status,
      updatedAt: serverTimestamp(),
    });
    if (status === 'refunded') {
      await updateDoc(doc(db, 'bookings', refund.bookingId), {
        paymentStatus: 'refunded',
        updatedAt: serverTimestamp(),
      });
    }
    await logAuditEvent({
      action: `refund_${status}`,
      targetType: 'refund',
      targetId: refund.refundId,
      summary: `Refund ${refund.bookingRef} (${formatAed(refund.amountMinor)}) marked ${status}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `refunds/${refund.refundId}`);
  }
}

export async function adminUpdateSettlementStatus(
  settlement: SettlementRecord,
  status: SettlementRecord['status'],
  adminNote: string,
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  try {
    await updateDoc(doc(db, 'settlements', settlement.settlementId), {
      status,
      adminNote: adminNote.slice(0, 480),
      updatedAt: serverTimestamp(),
    });
    if (status === 'paid') {
      const ldgRef = doc(db, 'ledgerEntries', randomId('ldg', 10));
      await setDoc(ldgRef, {
        entryId: ldgRef.id,
        supplierId: settlement.supplierId,
        supplierOwnerUid: settlement.supplierOwnerUid,
        entryType: 'settlement_payout',
        amountMinor: settlement.netPayableMinor,
        currency: 'AED',
        note: `Approved manual settlement payout ${settlement.settlementId}`,
        createdByUid: user.uid,
        createdAt: serverTimestamp(),
      });
    }
    await logAuditEvent({
      action: `settlement_${status}`,
      targetType: 'settlement',
      targetId: settlement.settlementId,
      summary: `Settlement for ${settlement.supplierName} (${formatAed(settlement.netPayableMinor)}) marked ${status}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `settlements/${settlement.settlementId}`);
  }
}

export async function adminSaveCommissionRule(payload: {
  defaultCommissionBps: number;
  vatBps: number;
  settlementThresholdMinor: number;
  settlementBasis: 'gross' | 'net';
  requireActivityApproval: boolean;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  try {
    await setDoc(doc(db, 'commissionRules', 'default'), {
      ruleId: 'default',
      ...payload,
      updatedByUid: user.uid,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      action: 'commission_rule_updated',
      targetType: 'commissionRule',
      targetId: 'default',
      summary: `Commission ${(payload.defaultCommissionBps / 100).toFixed(0)}%, included VAT ${(payload.vatBps / 100).toFixed(0)}% (all taxes & fees included), threshold ${formatAed(payload.settlementThresholdMinor)} (${payload.settlementBasis}).`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'commissionRules/default');
  }
}

export async function adminCreateInvite(email: string, role: AdminRole): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const inviteId = randomId('inv', 8);
  const cleanEmail = email.trim().toLowerCase();
  try {
    await setDoc(doc(db, 'adminInvites', inviteId), {
      inviteId,
      email: cleanEmail,
      role,
      status: 'pending',
      invitedByUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const ntfId = randomId('ntf', 8);
    await setDoc(doc(db, 'notifications', ntfId), {
      notificationId: ntfId,
      recipientUid: user.uid,
      recipientRole: 'admin',
      recipientMasked: maskEmailAddress(cleanEmail),
      type: 'admin_invite',
      subject: `Admin Invitation — ${role.replace('_', ' ')}`,
      bodyPreview: `Invitation issued for ${cleanEmail} to join Rango Travel Guide Admin Console with role ${role}. Recipient must sign in with a verified account matching this email.`,
      deliveryStatus: 'logged_sandbox',
      retryCount: 0,
      relatedRef: inviteId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      action: 'admin_invite_created',
      targetType: 'adminInvite',
      targetId: inviteId,
      summary: `Invited ${cleanEmail} as ${role}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `adminInvites/${inviteId}`);
  }
}

export async function adminRevokeInvite(invite: AdminInvite): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  try {
    await updateDoc(doc(db, 'adminInvites', invite.inviteId), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      action: 'admin_invite_revoked',
      targetType: 'adminInvite',
      targetId: invite.inviteId,
      summary: `Revoked pending invite for ${invite.email}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `adminInvites/${invite.inviteId}`);
  }
}

export async function adminUpdateAdminRole(admin: AdminRecord, role: AdminRole): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  try {
    await updateDoc(doc(db, 'admins', admin.uid), { role });
    await logAuditEvent({
      action: 'admin_role_updated',
      targetType: 'admin',
      targetId: admin.uid,
      summary: `Changed ${admin.email} role from ${admin.role} to ${role}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `admins/${admin.uid}`);
  }
}

export async function adminRemoveAdmin(admin: AdminRecord): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  if (admin.uid === user.uid) {
    throw new Error('You cannot remove your own admin access.');
  }
  try {
    await deleteDoc(doc(db, 'admins', admin.uid));
    await logAuditEvent({
      action: 'admin_removed',
      targetType: 'admin',
      targetId: admin.uid,
      summary: `Removed admin access for ${admin.email}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `admins/${admin.uid}`);
  }
}

export async function adminRetryNotification(notif: NotificationRecord): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notif.notificationId), {
      deliveryStatus: 'logged_sandbox',
      retryCount: notif.retryCount + 1,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notif.notificationId}`);
  }
}

export async function seedSampleMarketplace(): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Super admin sign-in required.');

  try {
    const sentinelRef = doc(db, 'appMeta', 'seed_status');
    const sentinelSnap = await getDoc(sentinelRef);
    if (sentinelSnap.exists() && sentinelSnap.data()?.seeded === true) {
      return 'Sample UAE marketplace catalog is already seeded.';
    }

    // Batch 1: Suppliers + default commission rule
    const b1 = writeBatch(db);
    for (const sup of buildDemoSuppliers(user.uid)) {
      b1.set(doc(db, 'suppliers', sup.supplierId), {
        ...sup,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    b1.set(doc(db, 'commissionRules', 'default'), {
      ruleId: 'default',
      defaultCommissionBps: DEFAULT_COMMISSION_BPS,
      vatBps: 0,
      settlementThresholdMinor: DEFAULT_SETTLEMENT_THRESHOLD_MINOR,
      settlementBasis: 'gross',
      requireActivityApproval: true,
      updatedByUid: user.uid,
      updatedAt: serverTimestamp(),
    });
    await b1.commit();

    // Batch 2: Activities (parent suppliers now exist)
    const b2 = writeBatch(db);
    for (const act of DEMO_ACTIVITIES) {
      b2.set(doc(db, 'activities', act.activityId), {
        ...act,
        supplierOwnerUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await b2.commit();

    // Batch 3+: Availability slots in safe chunks
    const slots = buildDemoSlots(user.uid);
    for (let i = 0; i < slots.length; i += 25) {
      const chunk = slots.slice(i, i + 25);
      const bSlots = writeBatch(db);
      for (const slot of chunk) {
        bSlots.set(doc(db, 'availabilitySlots', slot.slotId), {
          ...slot,
          updatedAt: serverTimestamp(),
        });
      }
      await bSlots.commit();
    }

    await setDoc(sentinelRef, { seeded: true, updatedAt: serverTimestamp() });
    await logAuditEvent({
      action: 'marketplace_seeded',
      targetType: 'appMeta',
      targetId: 'seed_status',
      summary: `Seeded ${DEMO_ACTIVITIES.length} UAE activities and ${slots.length} availability slots.`,
    });

    return `Seeded 4 UAE suppliers, ${DEMO_ACTIVITIES.length} curated activities, and ${slots.length} timed slots.`;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seed');
  }
}
