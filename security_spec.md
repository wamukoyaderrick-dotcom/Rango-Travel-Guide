# Security Specification — Rango Travel Guide (Firestore Rules TDD)

## 1. Data Invariants
1. **No Self-Assigned Roles**: A user cannot write `admins/{uid}` unless their verified token email matches the bootstrapped owner email (`wamukoyaderrick@gmail.com`) or they atomically accept a `pending` `adminInvites/{inviteId}` matching their verified email.
2. **Supplier Isolation & Pending Gate**: A supplier can only register with `status: 'pending'` and `ownerUid == request.auth.uid`. They cannot self-approve, change `commissionBps`, or list/read another supplier's bookings, settlements, ledger entries, or notifications.
3. **PII Split Isolation**: Private email, phone, and nationality reside in `users/{uid}/private/profile`, readable strictly by the owning user or an admin. Public QR ticket documents (`tickets/{ticketId}`) contain zero contact PII.
4. **Immutable Financial & Audit Records**: `ledgerEntries` and `auditEvents` disallow all `update` and `delete` operations.
5. **Minor-Unit Integrity & Threshold Gate**: All money fields are integers (`>= 0`) in `AED` fils. Suppliers can only request settlements when `grossEligibleMinor >= 500000` (AED 5,000.00) and always starting at `status: 'requested'`.
6. **Strict Server Timestamps**: All `createdAt` and `updatedAt` fields require `request.time`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Self-Admin Escalation**: Customer attempts `CREATE /admins/{myUid}` with `{ role: 'super_admin' }` without an invite. → `PERMISSION_DENIED`
2. **Email Spoof Admin Login**: Unverified user with `email: 'wamukoyaderrick@gmail.com'` and `email_verified: false` tries to create `admins/{uid}`. → `PERMISSION_DENIED`
3. **Supplier Self-Approval**: Supplier updates `/suppliers/{myId}` with `{ status: 'approved' }`. → `PERMISSION_DENIED`
4. **Commission Tampering**: Supplier updates `/suppliers/{myId}` with `{ commissionBps: 0 }`. → `PERMISSION_DENIED`
5. **Shadow Field Injection**: User updates `/users/{uid}` with `{ displayName: 'A', isAdmin: true }`. → `PERMISSION_DENIED`
6. **Cross-Supplier Data Read**: Supplier A queries `/bookings` without `where('supplierOwnerUid', '==', uidA)` or reads Supplier B's booking. → `PERMISSION_DENIED`
7. **PII Blanket Read**: Customer B attempts `GET /users/{uidA}/private/profile`. → `PERMISSION_DENIED`
8. **Ledger Mutation**: Admin or Supplier attempts `UPDATE` or `DELETE` on `/ledgerEntries/{entryId}`. → `PERMISSION_DENIED`
9. **Early Settlement Bypass**: Supplier creates `/settlements/{id}` with `status: 'paid'` or `grossEligibleMinor: 100000`. → `PERMISSION_DENIED`
10. **ID Poisoning**: Attacker creates `/activities/{1.5KB_junk_id}` failing `isValidId()`. → `PERMISSION_DENIED`
11. **Client Timestamp Forgery**: Customer creates `/bookings/{id}` with backdated `createdAt`. → `PERMISSION_DENIED`
12. **Audit Log Deletion**: Super admin attempts `DELETE /auditEvents/{id}`. → `PERMISSION_DENIED`
