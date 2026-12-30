export type AdminRole = 'super_admin' | 'operations' | 'finance' | 'supplier_manager';

export type Emirate = 'Dubai' | 'Abu Dhabi' | 'Ras Al Khaimah' | 'Sharjah' | 'Fujairah';

export type ActivityCategory =
  | 'Desert'
  | 'Architecture'
  | 'Water'
  | 'Culture'
  | 'Mountains'
  | 'Private';

export type CancellationPolicy = 'flexible_24h' | 'moderate_48h' | 'non_refundable';

export type SupplierStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export type ActivityStatus =
  | 'draft'
  | 'pending_review'
  | 'pending_approval'
  | 'approved'
  | 'published'
  | 'changes_requested'
  | 'paused'
  | 'rejected'
  | 'archived';

export type PricingModel = 'per_person' | 'per_unit' | 'per_group' | 'tiered';

export type ConfirmationMethod = 'instant' | 'manual';

export type ResourceType =
  | 'jet_ski'
  | 'boat'
  | 'vehicle'
  | 'instructor'
  | 'equipment'
  | 'room'
  | 'other';

export interface ActivityPackage {
  name: string;
  description: string;
  priceMultiplierPct: number; // 100 = 1.0x base price
}

export interface ActivityAddon {
  addonId: string;
  name: string;
  description: string;
  priceMinor: number;
  pricingBasis: 'per_booking' | 'per_person' | 'per_unit';
  optional: boolean;
  active: boolean;
}

export interface ActivityFaq {
  question: string;
  answer: string;
}

export interface SeasonalWindow {
  windowId: string;
  label: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  openTime: string; // HH:MM
  closeTime: string; // HH:MM
  priceAdjustmentPct: number; // 0 = no change, +15 = +15%
}

export interface BlockedSlotRef {
  dateLabel: string; // YYYY-MM-DD
  timeLabel: string; // HH:MM
  reason?: string;
}

export interface ScheduleConfig {
  operatingDays: number[]; // 0=Sun..6=Sat
  openTime: string; // HH:MM (Asia/Dubai)
  closeTime: string; // HH:MM (Asia/Dubai)
  slotIntervalMinutes: number; // e.g., 30, 60
  defaultBookingCutoffMinutes: number; // e.g., 120
  advanceBookingDays: number; // e.g., 90
  blockedDates: string[]; // YYYY-MM-DD
  blockedSlots: BlockedSlotRef[];
  seasonalWindows: SeasonalWindow[];
}

export interface ActivityLocation {
  address: string;
  area?: string;
  landmark?: string;
  emirate: Emirate;
  lat: number | null;
  lng: number | null;
  meetingInstructions: string;
  pickupAvailable: boolean;
  pickupZones?: string;
  parkingInfo?: string;
  googleMapsUrl?: string;
}

export interface BookingRequirements {
  minAge?: number;
  maxAge?: number;
  minParticipants: number;
  maxParticipants: number;
  participantsPerUnit: number; // e.g., 2 riders per jet ski
  unitLabel: string; // e.g., "jet ski", "boat", "vehicle", "guest"
  fitnessLevel: 'easy' | 'moderate' | 'challenging';
  licenseRequired: boolean;
  licenseDetails?: string;
  idRequired: boolean;
  dressCode?: string;
  healthRestrictions?: string;
  accessibilityNotes?: string;
  waiverRequired: boolean;
  confirmationMethod: ConfirmationMethod;
  bookingCutoffHours: number;
  customQuestions: string[];
}

export interface CancellationConfig {
  policyType: CancellationPolicy;
  customHoursBefore: number;
  refundPctBeforeCutoff: number;
  refundPctAfterCutoff: number;
  weatherPolicy: string;
  rescheduleAllowed: boolean;
  rescheduleHoursBefore: number;
  noShowPolicy: string;
  summary: string;
}

export interface AdditionalInfo {
  whatToBring: string[];
  notSuitableFor: string[];
  knowBeforeYouGo: string[];
  safetyGuidelines: string;
  insuranceIncluded: boolean;
  insuranceSummary?: string;
  seasonalNotes?: string;
  emergencyContact?: string;
  faqs: ActivityFaq[];
  addons: ActivityAddon[];
}

export interface CategorySpecificConfig {
  // Water / Jet Ski
  ridersPerVessel?: number;
  swimRequirement?: string;
  safetyBriefingMinutes?: number;
  lifeJacketsIncluded?: boolean;
  // Boat
  vesselName?: string;
  vesselMaxPassengers?: number;
  crewIncluded?: boolean;
  // Desert / Vehicles
  vehicleType?: string;
  seatsPerVehicle?: number;
  duneBashingIntensity?: 'mild' | 'moderate' | 'intense';
  // General
  languages?: string[];
  tags?: string[];
}

export interface ActivityOption {
  optionId: string;
  activityId: string;
  supplierId: string;
  supplierOwnerUid: string;
  name: string;
  description: string;
  durationMinutes: number;
  prepMinutes: number;
  turnaroundMinutes: number;
  priceMinor: number;
  childPriceMinor?: number;
  pricingModel: PricingModel;
  participantsPerUnit: number;
  minParticipants: number;
  maxParticipants: number;
  capacityPerDeparture: number;
  resourceIds: string[];
  unitsRequiredPerBooking: number; // for fixed/per_group or fallback
  availableDays: number[]; // 0=Sun..6=Sat
  departureTimes: string[]; // ['09:00', '10:30', ...]
  blockedDates: string[];
  bookingCutoffMinutes: number;
  cancellationPolicy: CancellationPolicy;
  confirmationMethod: ConfirmationMethod;
  status: 'active' | 'inactive' | 'archived';
  sortOrder: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ActivityMediaItem {
  mediaId: string;
  activityId: string;
  supplierId: string;
  supplierOwnerUid: string;
  type: 'image' | 'video';
  url: string;
  caption?: string;
  altText?: string;
  isFeatured: boolean;
  sortOrder: number;
  source: 'upload' | 'url';
  mimeType?: string;
  sizeBytes?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MaintenanceBlock {
  blockId: string;
  dateLabel: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  quantityBlocked: number;
  reason: string;
}

export interface InventoryResource {
  resourceId: string;
  supplierId: string;
  supplierOwnerUid: string;
  name: string;
  resourceType: ResourceType;
  totalQuantity: number;
  maxOccupancyPerUnit: number;
  defaultPrepMinutes: number;
  defaultTurnaroundMinutes: number;
  status: 'active' | 'maintenance' | 'retired';
  notes?: string;
  maintenanceBlocks: MaintenanceBlock[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ResourceScheduleBlock {
  blockId: string;
  startMin: number; // 0..1440+ in Asia/Dubai minutes from midnight
  endMin: number;
  quantity: number;
  kind: 'hold' | 'booking' | 'maintenance';
  refId: string; // holdId | bookingId | maintenance blockId
  activityId?: string;
  optionId?: string;
  expiresAtMs?: number;
}

export interface ResourceScheduleDoc {
  scheduleId: string; // `${resourceId}_${YYYYMMDD}`
  resourceId: string;
  supplierId: string;
  supplierOwnerUid: string;
  dateLabel: string; // YYYY-MM-DD
  totalQuantity: number;
  blocks: ResourceScheduleBlock[];
  version: number;
  updatedAt?: unknown;
}

export interface InventoryAllocation {
  allocationId: string;
  resourceId: string;
  activityId: string;
  optionId: string;
  supplierId: string;
  supplierOwnerUid: string;
  dateLabel: string;
  startTime: string;
  endTime: string;
  startMin: number;
  endMin: number;
  quantityAllocated: number;
  refType: 'hold' | 'booking';
  refId: string;
  status: 'held' | 'confirmed' | 'released' | 'cancelled';
  expiresAtMs?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ActivityRevision {
  revisionId: string;
  activityId: string;
  supplierId: string;
  supplierOwnerUid: string;
  revisionNumber: number;
  action:
    | 'draft_saved'
    | 'submitted'
    | 'approved'
    | 'published'
    | 'changes_requested'
    | 'rejected'
    | 'paused'
    | 'archived'
    | 'resubmitted';
  feedback?: string;
  actorUid: string;
  actorEmail: string;
  actorRole: 'supplier' | 'admin';
  snapshotSummary: string;
  createdAt?: unknown;
}

export interface ActivityReview {
  reviewId: string;
  activityId: string;
  supplierId: string;
  supplierOwnerUid: string;
  bookingId?: string;
  customerUid: string;
  customerName: string;
  rating: number;
  comment: string;
  supplierReply?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  photoUrl?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPrivateProfile {
  uid: string;
  email: string;
  phone?: string;
  nationality?: string;
  preferredCurrency?: 'AED';
  updatedAt?: unknown;
}

export interface AdminRecord {
  uid: string;
  email: string;
  displayName?: string;
  role: AdminRole;
  inviteId?: string;
  createdAt?: unknown;
}

export interface AdminInvite {
  inviteId: string;
  email: string;
  role: AdminRole;
  status: 'pending' | 'accepted' | 'revoked';
  invitedByUid: string;
  acceptedByUid?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SupplierRecord {
  supplierId: string;
  ownerUid: string;
  businessName: string;
  contactName: string;
  contactEmail: string;
  contactPhone?: string;
  emirate: Emirate;
  tradeLicenseRef: string;
  description?: string;
  status: SupplierStatus;
  commissionBps: number;
  adminNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ActivityRecord {
  activityId: string;
  supplierId: string;
  supplierOwnerUid: string;
  supplierName: string;
  title: string;
  subtitle?: string;
  description?: string;
  richDescription?: string; // structured markdown-lite text rendered safely
  highlights?: string[];
  exclusions?: string[];
  destination: Emirate;
  category: ActivityCategory;
  durationLabel: string;
  meetingPoint: string;
  cancellationPolicy: CancellationPolicy;
  basePriceMinor: number;
  currency: 'AED';
  imageUrl: string;
  inclusions?: string[];
  packages?: ActivityPackage[];
  timezone: 'Asia/Dubai';
  status: ActivityStatus;
  // Extended Individual Activity Listing Configuration fields (optional for backwards compatibility)
  primaryPricingModel?: PricingModel;
  commissionBps?: number;
  completionPct?: number;
  revisionNumber?: number;
  lastReviewFeedback?: string;
  lastReviewedBy?: string;
  lastReviewedAt?: string;
  location?: ActivityLocation;
  scheduleConfig?: ScheduleConfig;
  bookingRequirements?: BookingRequirements;
  cancellationConfig?: CancellationConfig;
  additionalInfo?: AdditionalInfo;
  categoryConfig?: CategorySpecificConfig;
  featuredResourceIds?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AvailabilitySlot {
  slotId: string;
  activityId: string;
  optionId?: string;
  supplierId: string;
  supplierOwnerUid: string;
  dateLabel: string;
  timeLabel: string;
  startUtc: string;
  timezone: 'Asia/Dubai';
  capacityTotal: number;
  capacityHeld: number;
  capacityBooked: number;
  priceMinor: number;
  currency: 'AED';
  status: 'active' | 'closed';
  version: number;
  updatedAt?: unknown;
}

export interface InventoryHold {
  holdId: string;
  slotId: string;
  activityId: string;
  optionId?: string;
  customerUid: string;
  quantity: number;
  unitsReserved?: number;
  resourceAllocations?: {
    resourceId: string;
    scheduleId: string;
    blockId: string;
    quantity: number;
    startMin: number;
    endMin: number;
    dateLabel: string;
  }[];
  expiresAtMs: number;
  status: 'active' | 'converted' | 'released' | 'expired';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SelectedAddonSnapshot {
  addonId: string;
  name: string;
  priceMinor: number;
  quantity: number;
  totalMinor: number;
}

export interface BookingRecord {
  bookingId: string;
  bookingRef: string;
  ticketId: string;
  idempotencyKey: string;
  customerUid: string;
  leadName: string;
  leadEmail: string;
  leadPhone?: string;
  supplierId: string;
  supplierOwnerUid: string;
  supplierName: string;
  activityId: string;
  activityTitle: string;
  destination?: string;
  packageName?: string;
  optionId?: string;
  optionName?: string;
  durationMinutes?: number;
  pricingModel?: PricingModel;
  unitsReserved?: number;
  unitPriceMinor?: number;
  addonsMinor?: number;
  selectedAddons?: SelectedAddonSnapshot[];
  confirmationMethod?: ConfirmationMethod;
  cancellationSummary?: string;
  resourceAllocations?: {
    resourceId: string;
    resourceName?: string;
    dateLabel: string;
    startMin: number;
    endMin: number;
    quantity: number;
  }[];
  slotId: string;
  holdId?: string;
  slotDateLabel: string;
  slotTimeLabel: string;
  timezone: 'Asia/Dubai';
  cancellationPolicy: CancellationPolicy;
  participantCount: number;
  grossMinor: number;
  discountMinor: number;
  feesMinor: number;
  taxMinor: number;
  commissionBps: number;
  commissionMinor: number;
  supplierNetMinor: number;
  refundMinor: number;
  currency: 'AED';
  paymentMode: 'sandbox';
  paymentStatus: 'sandbox_paid' | 'refund_pending' | 'refunded';
  status: 'confirmed' | 'cancelled' | 'checked_in';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TicketRecord {
  ticketId: string;
  bookingId: string;
  bookingRef: string;
  customerUid: string;
  supplierId: string;
  supplierOwnerUid: string;
  supplierName: string;
  activityTitle: string;
  destination: string;
  slotDateLabel: string;
  slotTimeLabel: string;
  timezone: 'Asia/Dubai';
  participantCount: number;
  status: 'valid' | 'checked_in' | 'cancelled';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RefundRecord {
  refundId: string;
  bookingId: string;
  bookingRef: string;
  customerUid: string;
  supplierId: string;
  supplierOwnerUid: string;
  amountMinor: number;
  currency: 'AED';
  reason: string;
  status: 'requested' | 'approved' | 'refunded' | 'rejected';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CommissionRule {
  ruleId: string;
  defaultCommissionBps: number;
  vatBps: number;
  settlementThresholdMinor: number;
  settlementBasis: 'gross' | 'net';
  requireActivityApproval: boolean;
  updatedByUid: string;
  updatedAt?: unknown;
}

export interface LedgerEntry {
  entryId: string;
  bookingId?: string;
  bookingRef?: string;
  supplierId: string;
  supplierOwnerUid: string;
  entryType: 'booking_gross' | 'commission_fee' | 'refund_debit' | 'settlement_payout';
  amountMinor: number;
  currency: 'AED';
  note: string;
  createdByUid: string;
  createdAt?: unknown;
}

export interface SettlementRecord {
  settlementId: string;
  supplierId: string;
  supplierOwnerUid: string;
  supplierName: string;
  grossEligibleMinor: number;
  commissionMinor: number;
  refundsMinor: number;
  netPayableMinor: number;
  currency: 'AED';
  status: 'requested' | 'approved' | 'paid' | 'rejected';
  adminNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NotificationRecord {
  notificationId: string;
  recipientUid: string;
  recipientRole: 'customer' | 'supplier' | 'admin';
  recipientMasked: string;
  type:
    | 'booking_ticket'
    | 'supplier_booking_alert'
    | 'cancellation_customer'
    | 'cancellation_supplier'
    | 'supplier_status'
    | 'activity_review'
    | 'settlement_update'
    | 'admin_invite';
  subject: string;
  bodyPreview: string;
  deliveryStatus: 'logged_sandbox' | 'queued' | 'failed';
  retryCount: number;
  relatedRef?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditEvent {
  eventId: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt?: unknown;
}
