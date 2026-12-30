# Changelog

## Phase 3 — Marketplace Redesign & Pre-Launch Readiness Console (2026-12-25)
- Redesigned Customer Homepage (`MarketplaceHome.tsx`), dark multi-column footer (`App.tsx`), and Single Activity Detail Page (`ActivityDetailView.tsx`) with synced wishlist storage, bento gallery lightbox, and searchable reviews.
- Upgraded `MyBookingsView.tsx`, `TicketModal.tsx`, `VerifyTicketView.tsx` (with cryptographic QR HMAC signature checking via `/api/tickets/verify-signature`), and `AdminPortalView.tsx` onto the unified Rango Design System.
- Added CSV export for Admin Bookings & Immutable Ledger alongside the JSON Backup Snapshot export, search filtering across admin tables, and the **Phase 3 Launch Readiness** panel.
- Expanded `server.ts` `/api/health` readiness flags and added fail-closed `POST /api/payments/webhook` HMAC verification adapter (`PAYMENT_PROVIDER`, `PAYMENT_WEBHOOK_SECRET`).

## Phase 2 — SEO, Consent Banner, Email/Storage Adapters, Reviews & Backup Export (2026-12-25)
- Enhanced `index.html` with 120–160 char meta description, OpenGraph & Twitter Cards, and Schema.org JSON-LD (`TravelAgency` + `WebSite` `SearchAction`), plus dynamic canonical & `og:url` updates in `src/App.tsx`.
- Added `GET /robots.txt` and `GET /sitemap.xml` on `server.ts`.
- Added authenticated `POST /api/emails/send` Resend adapter (guarded by `EMAIL_PROVIDER=resend` env config and verified self-recipient check) and live integration status flags on `GET /api/health`.
- Expanded `.env.example` with placeholders for email, cloud object storage, and consent-gated analytics.
- Added minimal `ConsentBanner` component (`rango_consent_v1`) with footer **Privacy & Cookies** trigger.
- Added customer 1–5 star review submission inside `MyBookingsView.tsx` (persisting reviewed state across reloads).
- Added **Export JSON Backup** snapshot download for `super_admin` and Integration Readiness card in Admin Overview.

## Individual Activity Listing Configuration Module (2026-12-25)
- Added Firestore collections & deployed ESLint-audited security rules for `activityOptions`, `activityMedia`, `inventoryResources`, `resourceSchedules` (atomic versioned daily lock docs), `inventoryAllocations`, `activityRevisions`, and `activityReviews`.
- Added shared pure TypeScript overlap & pricing engine (`src/lib/inventoryEngine.ts`) shared across `server.ts` and client Firestore transactions.
- Added Express endpoints `POST /api/media/upload` (auth + magic-byte validated JPEG/PNG/WebP/GIF up to 5 MB), `DELETE /api/media/:filename`, and `POST /api/inventory/check-availability`; extended `POST /api/payments/sandbox-intent` for multi-option pricing models and add-ons.
- Built 12-step Activity Configuration Wizard (`ActivityWizard.tsx`) with auto-save, draft recovery, validation, completion %, category-specific fields, OpenStreetMap coordinate picker, seasonal windows, add-ons, FAQs, and preview/submit.
- Built 12-tab Individual Activity Management Page (`ActivityManagerView.tsx`), multi-option CRUD with read-only 25% commission math (`OptionsPricingPanel.tsx`), real media upload gallery (`MediaGalleryPanel.tsx`), and shared resource pool manager with maintenance blocks & live overlap simulator (`SharedInventoryPanel.tsx`).
- Upgraded `SupplierPortalView.tsx` (Add New Activity wizard launch, Manage 12-tab view, Shared Inventory tab, Yoush Watersports test seeder), `AdminPortalView.tsx` (customer preview modal, feedback-based approve/request-changes/reject/pause/archive, revision history), and `ActivityDetailView.tsx` (gallery, video embed, map, option selector, live shared-inventory check, atomic booking, add-ons, FAQs, reviews with legacy slot fallback).
- Added one-click test seeder for **Yoush Watersports** (`Jet Ski Tour Dubai`, 30/45/60-min options sharing 14 jet skis) and **Private Red Dunes 4x4 Safari** (6 shared SUVs).

## Phase 1 Follow-Up — Role-Aware Sign In & Supplier Scheduling (2026-12-25)
- Replaced the single Sign In trigger with two options (**Sign in as User** and **Sign in as Supplier**) across the desktop dropdown, mobile menu, and authentication modal switcher. Selecting **Sign in as Supplier** routes to the Supplier Portal after authentication while keeping supplier approval strictly controlled by Admin review.
- Enhanced the approved Supplier Portal with quick **List Activity** and **Set Dates & Times** actions, optional initial date/time/capacity slot creation when submitting a new activity, per-activity links straight into availability scheduling, recurring daily slot creation (1–14 days), and **Close / Reopen** slot toggles.

## Phase 1 — Foundation, Three Portals & Sandbox Core (2026-12-25)
- Provisioned Firebase Firestore and Authentication and deployed hardened `firestore.rules` (audited with `@firebase/eslint-plugin-security-rules`).
- Added `firebase-blueprint.json`, `security_spec.md`, and `firestore.rules.test.ts` documenting security invariants and Dirty Dozen payloads.
- Added `server.ts` (Express + Vite middleware) with Firebase ID token verification (`jose`), idempotent sandbox payment intent endpoint, HMAC QR ticket signing/verification, and notification formatting.
- Built warm desert-editorial Customer Marketplace, Activity Detail view with 15-minute atomic inventory holds, Sandbox Checkout, printable privacy-safe QR tickets, My Bookings cancellation/refund workflow, and public Ticket Verification lookup.
- Built isolated Supplier Portal covering pending application onboarding, activity submissions, timed capacity slots, QR check-in, immutable ledger, notifications, and AED 5,000 gross settlement requests.
- Built invitation-only role-aware Admin Portal covering governance overview, one-time UAE sample catalog seeding, supplier/activity moderation, refund queue, ledger & manual payout approval, commission/VAT rules, admin invitations, Sandbox Email Delivery Log, and immutable audit trail.
- Generated 6 bespoke UAE editorial travel photographs.

## v4 Planning Package
- Initial planning package created from discussed requirements.
