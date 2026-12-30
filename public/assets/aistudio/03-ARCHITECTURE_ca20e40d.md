# Proposed architecture — review before implementation
React/TypeScript frontend, server-side Node.js API, Firebase Authentication for Google and email/password. Choose Firestore with transactions or PostgreSQL with transactional constraints after evaluating inventory and financial requirements; do not mix databases without a clear reason. Cloud hosting and email/payment providers require owner approval. Existing WordPress/WooCommerce/Traveler/Dokan assets may be retained as a separate integration or replaced after audit; do not overwrite them.

## Data model
Users, role assignments, customer profiles, suppliers, supplier memberships, activities, packages, availability slots, inventory holds, bookings, participants, tickets, payments, refunds, commission rules, ledger entries, settlements, notifications and audit events. Include IDs, ownership, timestamps, status and version fields as appropriate. Store monetary amounts in minor units with currency; use UTC timestamps plus destination timezone for display.

## Boundaries
Validate identity and permissions on the server for every operation. Never trust role, price, supplier ID or payment status supplied by the client. Assign admin roles only through controlled provisioning. Restrict storage and database access to authorized users. Verify payment webhooks and process idempotently. Use transactional inventory holds and expiry, durable notification jobs and immutable financial history. Keep secrets server-side. Plan for backups, logging without secrets and least privilege.

## Decisions to approve
Database, hosting budget, payment provider and supported UAE marketplace payout model, email provider, cancellation/refund rules, commission basis, tax treatment, settlement schedule, migration from WordPress and domain cutover. No live changes without approval.
