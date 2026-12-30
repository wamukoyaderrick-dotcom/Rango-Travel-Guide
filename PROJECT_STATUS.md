# Project Status — Rango Travel Guide

**Current Phase:** 03 — Marketplace Redesign & Pre-Launch Readiness Console (Implemented in Sandbox Mode)
**Environment:** Sandbox mode by default (Firebase Auth + Cloud Firestore provisioned; test payments and email log active until live payment gateway keys, Resend keys, external storage, and GCP Cloud Billing are connected). No live payments, live emails, WordPress changes, or DNS changes have been made.

## Confirmed Decisions
- **Database & Auth:** Firebase Firestore (`ai-studio-865daf75-01c4-4289-ba1a-665c8bb515cb`) with Firebase Authentication (Google Sign-In + Email/Password UI and password recovery).
- **Money Rules:** 25% default commission (`2500` bps), AED 5,000.00 **gross** settlement request threshold (`500000` fils), **all taxes and fees included in listed prices** (`totalMinor === grossMinor`; any configured UAE VAT rate such as 5% is extracted inclusively rather than added at checkout).
- **Design System:** Unified **Rango Design System** (`--color-rtg-*` tokens, `ui/` component kit, `Cormorant Garamond` + `Plus Jakarta Sans` + `IBM Plex Mono`).
- **Owner Super Admin Bootstrap:** `wamukoyaderrick@gmail.com` (verified email required).

## Completed in Phase 3 (Engineering & Design Polish)
- **Customer Marketplace Redesign:** Rebuilt `MarketplaceHome.tsx` (light editorial hero, multi-field pill search bar, destination & collection photo strips, modern rounded 4-column experience cards with `localStorage` wishlist saving, value proposition cards, and directory tabs) and upgraded `App.tsx` with a robust multi-column dark footer.
- **Single Activity Page Redesign:** Rebuilt `ActivityDetailView.tsx` with breadcrumbs, wishlist/share bar, bento gallery collage + lightbox modal, 2×2 **About this activity** card, structured left-label editorial sections, sticky rounded booking card, **You might also like** recommendations, and searchable verified customer reviews.
- **Customer & Admin Portal Cohesive Upgrade:** Applied `ui/` components across `MyBookingsView.tsx` (status filter, search, cancellation confirmation modal), `TicketModal.tsx`, `VerifyTicketView.tsx` (live HMAC QR signature verification via `/api/tickets/verify-signature`), and `AdminPortalView.tsx` (search filters, Bookings & Ledger CSV exports, and **Phase 3 Launch Readiness** monitor).
- **Server Pre-Launch Gateway Readiness:** Added `PAYMENT_PROVIDER` and `PAYMENT_WEBHOOK_SECRET` config placeholders, fail-closed `POST /api/payments/webhook` HMAC verification adapter, and expanded `GET /api/health` readiness flags.

## Remaining External Setup Switches for Live Production Cutover
1. **Select & Configure Live UAE Payment Gateway:** Upgrade Firebase/GCP project to Cloud Billing, choose gateway (`stripe_uae`, `telr`, `network_intl`, or `paytabs`), and set `PAYMENT_PROVIDER`, `PAYMENT_WEBHOOK_SECRET`, and `QR_HMAC_SECRET`.
2. **Confirm Inclusive UAE VAT Reporting:** Set the internal VAT reporting percentage (`5` for 5% inclusive extraction) in Admin → **Commission & VAT** when tax invoicing is active—customer prices already include all taxes and fees.
3. **Enable Live Transactional Email & External Media Storage:** Set `EMAIL_PROVIDER=resend` + `EMAIL_FROM` + `EMAIL_PROVIDER_API_KEY`, and set `STORAGE_PROVIDER=s3_compatible` + `STORAGE_BUCKET` + `STORAGE_PUBLIC_BASE_URL` (replacing `/uploads`).
4. **Automated Scheduled Backups & Domain Cutover:** Enable scheduled Firestore cloud exports (`gcloud firestore export`) under GCP Billing and execute the planned cutover for `rangotravelguide.com`.
