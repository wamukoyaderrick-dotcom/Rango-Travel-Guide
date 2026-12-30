# Product requirements
## Marketplace
Rango Travel Guide (rangotravelguide.com) is a tours and activities marketplace initially focused on Dubai and Abu Dhabi, with expansion to Ras Al Khaimah and beyond. Support multiple independent suppliers, destinations, categories, activities, packages, dates, times, capacity, prices, images, inclusions, meeting points and cancellation policies. Mobile-friendly search, filters, activity details and checkout.

## Accounts
Customer, supplier and admin portals each support Google and email/password login and account creation. Customer registration is public. Supplier registration creates a pending application; admin approval is required before selling. Admin creation is invitation-only, with the first admin securely provisioned by the owner. Google sign-in does not grant supplier approval or admin rights. Password reset for email/password accounts; Google-only users recover through Google or securely add a password. Verify email and protect sessions. Each account has its own profile and authorized data only; supplier teams may be added later with explicit permissions. Admin roles: super admin, operations, finance, supplier manager.

## Customer
Search and book activities, see profile, booking history, tickets, cancellations, refund status and notifications. Collect participant and contact details as needed. Show total price, currency, cancellation terms and availability before payment. Do not confirm until payment and inventory are verified.

## Supplier
Apply with business and contact information and verification documents; statuses pending, approved, rejected, suspended. Manage own profile, activities, availability, bookings, cancellation notifications, sales, commission and settlement statements. New or edited activities require approval as configured. No access to other suppliers' records. Pending suppliers cannot receive bookings.

## Admin
Manage suppliers, customers, activities, bookings, cancellation/refund requests, commission rules, settlement approvals and reports. Maintain audit logs and role-specific permissions. Avoid exposing sensitive data unnecessarily.

## Booking and tickets
Reserve capacity atomically with an expiring hold. Confirm only after verified payment (or approved offline payment workflow). Issue a unique, non-guessable ticket identifier and booking reference, with activity, date/time/timezone, participants, supplier and status. Email customer a ticket and notify supplier; provide downloadable ticket and QR verification without exposing private data. Cancellation updates ticket status, releases capacity where appropriate, triggers supplier and customer email, and initiates eligible refund workflow. Record all transitions; prevent duplicate charges, tickets and emails on retries.

## Money
Configurable commission, initially proposed 25% subject to owner approval. Record gross, discounts, fees, tax, commission, supplier net, refunds and currency using integer minor units. Keep an auditable ledger. Monthly settlement or request after AED 5,000 sales was discussed; confirm threshold basis, eligibility, fees and refund handling before implementation. Settlement requests require admin review; no automatic payout until approved and integrated. UAE payment provider and tax treatment require verification.

## Operations
Email booking confirmations, tickets, supplier notifications, cancellations and password resets. Use a reliable transactional email service, retry queue and delivery tracking. SEO-friendly public pages, sitemap, metadata, accessible responsive UI, analytics consent where required. Backups, monitoring, privacy and retention controls, staging and launch checklist.
