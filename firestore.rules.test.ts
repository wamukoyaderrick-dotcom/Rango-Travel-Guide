/**
 * Security Rules Verification Checklist (Dirty Dozen Payloads)
 * Maps each attack vector from security_spec.md to the rule gate in firestore.rules.
 */
export interface RuleTestCase {
  id: number;
  name: string;
  operation: 'CREATE' | 'UPDATE' | 'DELETE' | 'GET' | 'LIST';
  path: string;
  expected: 'PERMISSION_DENIED';
  enforcedBy: string;
}

export const DIRTY_DOZEN_TESTS: RuleTestCase[] = [
  {
    id: 1,
    name: 'Self-admin escalation without invite',
    operation: 'CREATE',
    path: '/admins/{myUid}',
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'Requires isBootstrappedOwner(), isSuperAdmin(), or pending matching adminInvites doc',
  },
  {
    id: 2,
    name: 'Unverified owner email spoofing',
    operation: 'CREATE',
    path: '/admins/{myUid}',
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isBootstrappedOwner() enforces request.auth.token.email_verified == true',
  },
  {
    id: 3,
    name: 'Supplier self-approval',
    operation: 'UPDATE',
    path: '/suppliers/{myId}',
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'Owner affectedKeys allowlist excludes status, commissionBps, and adminNote',
  },
  {
    id: 4,
    name: 'Supplier commission tampering',
    operation: 'UPDATE',
    path: '/suppliers/{myId}',
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'Only isSupplierManager() or isSuperAdmin() may alter commissionBps',
  },
  {
    id: 5,
    name: 'Shadow field injection on user profile',
    operation: 'UPDATE',
    path: '/users/{uid}',
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidUser() enforces keys().hasOnly() + affectedKeys().hasOnly()',
  },
  {
    id: 6,
    name: 'Cross-supplier booking list scrape',
    operation: 'LIST',
    path: '/bookings',
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'allow list requires existing().supplierOwnerUid == request.auth.uid or customerUid or isAdmin()',
  },
  {
    id: 7,
    name: 'PII blanket read on private user profile',
    operation: 'GET',
    path: '/users/{otherUid}/private/profile',
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'Split collection restricted strictly to isOwner(userId) || isAdmin()',
  },
  {
    id: 8,
    name: 'Ledger mutation or deletion',
    operation: 'UPDATE',
    path: '/ledgerEntries/{entryId}',
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'allow update, delete: if false;',
  },
  {
    id: 9,
    name: 'Early settlement request below AED 5,000 gross',
    operation: 'CREATE',
    path: '/settlements/{id}',
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'Requires incoming().grossEligibleMinor >= 500000 && incoming().status == "requested"',
  },
  {
    id: 10,
    name: 'Document ID poisoning (1.5KB junk ID)',
    operation: 'CREATE',
    path: '/activities/{junkId}',
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidId() limits length to 128 and regex ^[a-zA-Z0-9_\\-]+$',
  },
  {
    id: 11,
    name: 'Client timestamp forgery',
    operation: 'CREATE',
    path: '/bookings/{id}',
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'Requires createdAt == request.time && updatedAt == request.time',
  },
  {
    id: 12,
    name: 'Audit log deletion',
    operation: 'DELETE',
    path: '/auditEvents/{id}',
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'allow update, delete: if false;',
  },
];
