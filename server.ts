import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { z } from 'zod';
import {
  buildOccupiedWindow,
  calculateOptionPriceBreakdown,
  calculateUnitsRequired,
  computeResourceAvailableUnits,
} from './src/lib/inventoryEngine.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig = fs.existsSync(configPath)
  ? (JSON.parse(fs.readFileSync(configPath, 'utf-8')) as { projectId?: string })
  : { projectId: '' };

const PROJECT_ID = firebaseConfig.projectId || '';
const QR_HMAC_SECRET = process.env.QR_HMAC_SECRET || crypto.randomBytes(32).toString('hex');
const PORT = Number(process.env.PORT || 3000);

const UPLOADS_DIR = path.resolve(__dirname, 'public', 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);

interface AuthenticatedRequest extends express.Request {
  authUser?: {
    uid: string;
    email?: string;
    emailVerified?: boolean;
  };
}

async function requireAuth(
  req: AuthenticatedRequest,
  res: express.Response,
  next: express.NextFunction,
): Promise<void> {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token || !PROJECT_ID) {
    res.status(401).json({ error: 'Invalid authentication token.' });
    return;
  }
  try {
    const { payload } = await jwtVerify(token, JWKS, {
      issuer: `https://securetoken.google.com/${PROJECT_ID}`,
      audience: PROJECT_ID,
    });
    const uid = typeof payload.sub === 'string' ? payload.sub : '';
    if (!uid) {
      res.status(401).json({ error: 'Invalid token subject.' });
      return;
    }
    req.authUser = {
      uid,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      emailVerified: Boolean(payload.email_verified),
    };
    next();
  } catch {
    res.status(401).json({ error: 'Session verification failed. Please sign in again.' });
  }
}

function signQrPayload(ticketId: string, bookingRef: string): string {
  const message = `${ticketId}.${bookingRef}`;
  return crypto.createHmac('sha256', QR_HMAC_SECRET).update(message).digest('hex').slice(0, 24);
}

// Bounded in-memory idempotency store for sandbox payment intents
const MAX_IDEMPOTENCY_KEYS = 1000;
const sandboxPaymentCache = new Map<
  string,
  {
    paymentRef: string;
    grossMinor: number;
    commissionMinor: number;
    supplierNetMinor: number;
    taxMinor: number;
    currency: 'AED';
    status: 'sandbox_paid';
    createdAt: string;
  }
>();

const sandboxIntentSchema = z.object({
  idempotencyKey: z.string().regex(/^[a-zA-Z0-9_-]{8,128}$/),
  unitPriceMinor: z.number().int().positive().max(100_000_000),
  participantCount: z.number().int().min(1).max(50),
  pricingModel: z.enum(['per_person', 'per_unit', 'per_group', 'tiered']).default('per_person'),
  participantsPerUnit: z.number().int().min(1).max(50).default(1),
  addonsMinor: z.number().int().min(0).max(50_000_000).default(0),
  commissionBps: z.number().int().min(0).max(5000).default(2500),
  vatBps: z.number().int().min(0).max(2000).default(0),
});

const signTicketSchema = z.object({
  ticketId: z.string().regex(/^[a-zA-Z0-9_-]{12,128}$/),
  bookingRef: z.string().min(6).max(40),
});

const verifyTicketSchema = z.object({
  ticketId: z.string().regex(/^[a-zA-Z0-9_-]{12,128}$/),
  bookingRef: z.string().min(6).max(40),
  signature: z.string().regex(/^[a-f0-9]{24}$/),
});

const emailPreviewSchema = z.object({
  type: z.enum([
    'booking_ticket',
    'supplier_booking_alert',
    'cancellation_customer',
    'cancellation_supplier',
  ]),
  recipientEmail: z.string().email().max(200),
  bookingRef: z.string().min(4).max(40),
  activityTitle: z.string().min(2).max(160),
  slotLabel: z.string().min(2).max(80),
  participantCount: z.number().int().min(1).max(50),
});

const emailSendSchema = z.object({
  to: z.string().email().max(200),
  subject: z.string().min(2).max(180),
  text: z.string().min(2).max(4000),
  bookingRef: z.string().regex(/^[a-zA-Z0-9_-]{4,40}$/).optional(),
});

function getSafeBaseUrl(): string {
  const candidate = (process.env.APP_URL || '').trim();
  if (candidate && candidate !== 'MY_APP_URL') {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
      }
    } catch {
      // Fall through to canonical production domain
    }
  }
  return 'https://rangotravelguide.com';
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function cleanEnvValue(raw: string | undefined): string {
  return (raw || '').trim().replace(/^['"]+|['"]+$/g, '').trim();
}

function isResendConfigured(): boolean {
  return (
    cleanEnvValue(process.env.EMAIL_PROVIDER).toLowerCase() === 'resend' &&
    Boolean(cleanEnvValue(process.env.EMAIL_PROVIDER_API_KEY)) &&
    Boolean(cleanEnvValue(process.env.EMAIL_FROM))
  );
}

function isExternalStorageConfigured(): boolean {
  return (
    (process.env.STORAGE_PROVIDER || '').toLowerCase() === 's3_compatible' &&
    Boolean((process.env.STORAGE_BUCKET || '').trim()) &&
    Boolean((process.env.STORAGE_PUBLIC_BASE_URL || '').trim())
  );
}

function getPaymentProviderStatus(): {
  provider: string;
  webhookSecretConfigured: boolean;
  liveReady: boolean;
} {
  const provider = (process.env.PAYMENT_PROVIDER || 'sandbox').trim().toLowerCase() || 'sandbox';
  const webhookSecret = (
    process.env.PAYMENT_WEBHOOK_SECRET ||
    process.env.SANDBOX_WEBHOOK_SECRET ||
    ''
  ).trim();
  const webhookSecretConfigured = webhookSecret.length >= 16;
  const liveReady = provider !== 'sandbox' && webhookSecretConfigured;
  return { provider, webhookSecretConfigured, liveReady };
}

const mediaUploadSchema = z.object({
  fileName: z.string().min(1).max(140),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
  dataBase64: z.string().min(32).max(8_000_000),
});

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const checkAvailabilitySchema = z.object({
  dateLabel: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  departureTime: z.string().regex(/^\d{2}:\d{2}$/),
  durationMinutes: z.number().int().min(15).max(1440),
  prepMinutes: z.number().int().min(0).max(240).default(0),
  turnaroundMinutes: z.number().int().min(0).max(240).default(0),
  participantCount: z.number().int().min(1).max(100),
  participantsPerUnit: z.number().int().min(1).max(100).default(1),
  pricingModel: z.enum(['per_person', 'per_unit', 'per_group', 'tiered']).default('per_person'),
  unitsRequiredPerBooking: z.number().int().min(1).max(50).optional(),
  resources: z
    .array(
      z.object({
        resourceId: z.string().min(1).max(128),
        name: z.string().min(1).max(140),
        totalQuantity: z.number().int().min(1).max(1000),
        status: z.enum(['active', 'maintenance', 'retired']),
        maintenanceBlocks: z
          .array(
            z.object({
              blockId: z.string(),
              dateLabel: z.string(),
              startTime: z.string(),
              endTime: z.string(),
              quantityBlocked: z.number().int().min(0),
              reason: z.string(),
            }),
          )
          .default([]),
        existingBlocks: z
          .array(
            z.object({
              blockId: z.string(),
              startMin: z.number().int().min(0),
              endMin: z.number().int().min(0),
              quantity: z.number().int().min(1),
              kind: z.enum(['hold', 'booking', 'maintenance']),
              refId: z.string(),
              expiresAtMs: z.number().optional(),
            }),
          )
          .default([]),
      }),
    )
    .max(10),
});

function hasValidImageMagicBytes(buf: Buffer, mimeType: string): boolean {
  if (buf.length < 12) return false;
  if (mimeType === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mimeType === 'image/gif') {
    return buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46;
  }
  if (mimeType === 'image/webp') {
    return (
      buf.toString('ascii', 0, 4) === 'RIFF' &&
      buf.toString('ascii', 8, 12) === 'WEBP'
    );
  }
  return false;
}

function maskEmail(email: string): string {
  const parts = email.split('@');
  if (parts.length !== 2) return '***';
  const local = parts[0];
  const visible = local.length <= 2 ? local[0] || '*' : local.slice(0, 2);
  return `${visible}***@${parts[1]}`;
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');

  // Serve uploaded activity images safely with strict nosniff header
  app.use(
    '/uploads',
    (_req, res, next) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      next();
    },
    express.static(UPLOADS_DIR),
  );

  // Larger JSON body limit strictly scoped to authenticated image upload
  app.post(
    '/api/media/upload',
    express.json({ limit: '9mb' }),
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      const parsed = mediaUploadSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid image upload payload. Use JPG, PNG, WebP, or GIF up to 5 MB.' });
        return;
      }

      const rawBase64 = parsed.data.dataBase64.replace(/^data:image\/[a-z+]+;base64,/, '');
      const buf = Buffer.from(rawBase64, 'base64');
      if (buf.length === 0 || buf.length > 5 * 1024 * 1024) {
        res.status(400).json({ error: 'Image must be between 1 byte and 5 MB.' });
        return;
      }
      if (!hasValidImageMagicBytes(buf, parsed.data.mimeType)) {
        res.status(400).json({ error: 'Uploaded file contents do not match the declared image format.' });
        return;
      }

      const ext = MIME_TO_EXT[parsed.data.mimeType];
      const safeUid = (req.authUser?.uid || 'anon').replace(/[^a-zA-Z0-9]/g, '').slice(0, 12);
      const storedName = `act_${safeUid}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
      const fullPath = path.resolve(UPLOADS_DIR, storedName);
      if (!fullPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload destination.' });
        return;
      }

      fs.writeFileSync(fullPath, buf);
      res.status(201).json({
        url: `/uploads/${storedName}`,
        fileName: storedName,
        mimeType: parsed.data.mimeType,
        sizeBytes: buf.length,
        source: 'upload',
      });
    },
  );

  app.use(express.json({ limit: '100kb' }));

  app.delete('/api/media/:filename', requireAuth, (req: AuthenticatedRequest, res) => {
    const filename = path.basename(req.params.filename || '');
    if (!/^act_[a-zA-Z0-9_]+\.(jpg|png|webp|gif)$/.test(filename)) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }
    const safeUid = (req.authUser?.uid || 'anon').replace(/[^a-zA-Z0-9]/g, '').slice(0, 12);
    if (!filename.startsWith(`act_${safeUid}_`)) {
      res.status(403).json({ error: 'You can only delete your own uploaded media.' });
      return;
    }
    const fullPath = path.resolve(UPLOADS_DIR, filename);
    if (!fullPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
    res.json({ ok: true });
  });

  app.get('/robots.txt', (_req, res) => {
    const baseUrl = getSafeBaseUrl();
    res.type('text/plain').send(
      [
        'User-agent: *',
        'Allow: /',
        'Disallow: /api/',
        `Sitemap: ${baseUrl}/sitemap.xml`,
        '',
      ].join('\n'),
    );
  });

  app.get('/sitemap.xml', (_req, res) => {
    const baseUrl = getSafeBaseUrl();
    const today = new Date().toISOString().slice(0, 10);
    const urls = [
      { loc: `${baseUrl}/`, changefreq: 'daily', priority: '1.0' },
      { loc: `${baseUrl}/#dubai`, changefreq: 'daily', priority: '0.9' },
      { loc: `${baseUrl}/#abu-dhabi`, changefreq: 'daily', priority: '0.9' },
      { loc: `${baseUrl}/#rak`, changefreq: 'weekly', priority: '0.8' },
    ];
    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...urls.map(
        (u) =>
          `  <url><loc>${escapeXml(u.loc)}</loc><lastmod>${today}</lastmod><changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority></url>`,
      ),
      '</urlset>',
      '',
    ].join('\n');
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.send(xml);
  });

  app.get('/api/health', (_req, res) => {
    const liveEmail = isResendConfigured();
    const externalStorage = isExternalStorageConfigured();
    const payment = getPaymentProviderStatus();
    const qrSecretConfigured = Boolean((process.env.QR_HMAC_SECRET || '').trim());
    res.json({
      ok: true,
      mode: liveEmail && externalStorage && payment.liveReady ? 'production_ready' : 'sandbox',
      currency: 'AED',
      appUrl: getSafeBaseUrl(),
      emailDelivery: liveEmail ? 'resend_configured' : 'sandbox_log_only',
      emailProvider: cleanEnvValue(process.env.EMAIL_PROVIDER).toLowerCase() || 'sandbox',
      emailFromConfigured: Boolean(cleanEnvValue(process.env.EMAIL_FROM)),
      emailKeyConfigured: Boolean(cleanEnvValue(process.env.EMAIL_PROVIDER_API_KEY)),
      mediaStorage: externalStorage ? 'external_configured' : 'local_uploads_sandbox',
      paymentProvider: payment.provider,
      webhookSecretConfigured: payment.webhookSecretConfigured,
      qrSecretConfigured,
      analyticsConfigured: Boolean((process.env.ANALYTICS_MEASUREMENT_ID || '').trim()),
    });
  });

  app.post('/api/inventory/check-availability', (req, res) => {
    const parsed = checkAvailabilitySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid availability check payload.' });
      return;
    }
    const data = parsed.data;
    const window = buildOccupiedWindow({
      departureTime: data.departureTime,
      durationMinutes: data.durationMinutes,
      prepMinutes: data.prepMinutes,
      turnaroundMinutes: data.turnaroundMinutes,
    });
    const unitsRequired = calculateUnitsRequired({
      participantCount: data.participantCount,
      participantsPerUnit: data.participantsPerUnit,
      pricingModel: data.pricingModel,
      unitsRequiredPerBooking: data.unitsRequiredPerBooking,
    });

    const checks = data.resources.map((r) => {
      const avail = computeResourceAvailableUnits({
        resource: {
          totalQuantity: r.totalQuantity,
          status: r.status,
          maintenanceBlocks: r.maintenanceBlocks,
        },
        blocks: r.existingBlocks,
        dateLabel: data.dateLabel,
        windowStartMin: window.startMin,
        windowEndMin: window.endMin,
      });
      return {
        resourceId: r.resourceId,
        name: r.name,
        total: avail.total,
        used: avail.used,
        available: avail.available,
        sufficient: avail.available >= unitsRequired,
      };
    });

    const available = checks.every((c) => c.sufficient);
    res.json({
      available,
      unitsRequired,
      window,
      checks,
    });
  });

  app.post('/api/payments/sandbox-intent', requireAuth, (req: AuthenticatedRequest, res) => {
    const parsed = sandboxIntentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid sandbox payment request.' });
      return;
    }

    const {
      idempotencyKey,
      unitPriceMinor,
      participantCount,
      pricingModel,
      participantsPerUnit,
      addonsMinor,
      commissionBps,
      vatBps,
    } = parsed.data;
    const scopedKey = `${req.authUser!.uid}:${idempotencyKey}`;

    const existing = sandboxPaymentCache.get(scopedKey);
    if (existing) {
      res.json({ ...existing, replayed: true, mode: 'sandbox' });
      return;
    }

    const breakdown = calculateOptionPriceBreakdown({
      unitPriceMinor,
      pricingModel,
      participantCount,
      participantsPerUnit,
      addonsTotalMinor: addonsMinor,
      commissionBps,
      vatBps,
    });

    const record = {
      paymentRef: `SBX-${crypto.randomBytes(6).toString('hex').toUpperCase()}`,
      grossMinor: breakdown.grossMinor,
      commissionMinor: breakdown.commissionMinor,
      supplierNetMinor: breakdown.supplierNetMinor,
      taxMinor: breakdown.taxMinor,
      currency: 'AED' as const,
      status: 'sandbox_paid' as const,
      createdAt: new Date().toISOString(),
    };

    if (sandboxPaymentCache.size >= MAX_IDEMPOTENCY_KEYS) {
      const oldestKey = sandboxPaymentCache.keys().next().value;
      if (oldestKey) sandboxPaymentCache.delete(oldestKey);
    }
    sandboxPaymentCache.set(scopedKey, record);

    res.json({ ...record, replayed: false, mode: 'sandbox' });
  });

  app.post('/api/payments/webhook', (req, res) => {
    const payment = getPaymentProviderStatus();
    if (!payment.liveReady) {
      res.status(503).json({
        ok: false,
        mode: 'sandbox',
        error:
          'Live payment webhooks are disabled until PAYMENT_PROVIDER and PAYMENT_WEBHOOK_SECRET are configured.',
      });
      return;
    }

    const rawSig = String(req.headers['x-rango-signature'] || '').trim();
    const secret = (
      process.env.PAYMENT_WEBHOOK_SECRET ||
      process.env.SANDBOX_WEBHOOK_SECRET ||
      ''
    ).trim();
    const expectedSig = crypto
      .createHmac('sha256', secret)
      .update(JSON.stringify(req.body || {}))
      .digest('hex');

    if (
      !rawSig ||
      rawSig.length !== expectedSig.length ||
      !crypto.timingSafeEqual(Buffer.from(rawSig, 'utf8'), Buffer.from(expectedSig, 'utf8'))
    ) {
      res.status(401).json({ ok: false, error: 'Invalid webhook signature.' });
      return;
    }

    res.json({
      ok: true,
      provider: payment.provider,
      verified: true,
    });
  });

  app.post('/api/tickets/sign', requireAuth, (req, res) => {
    const parsed = signTicketSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid ticket payload.' });
      return;
    }
    const signature = signQrPayload(parsed.data.ticketId, parsed.data.bookingRef);
    res.json({ signature });
  });

  app.post('/api/tickets/verify-signature', (req, res) => {
    const parsed = verifyTicketSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ valid: false });
      return;
    }
    const expected = signQrPayload(parsed.data.ticketId, parsed.data.bookingRef);
    const valid = crypto.timingSafeEqual(
      Buffer.from(expected, 'utf8'),
      Buffer.from(parsed.data.signature, 'utf8'),
    );
    res.json({ valid });
  });

  app.post('/api/email/preview', requireAuth, (req, res) => {
    const parsed = emailPreviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid notification payload.' });
      return;
    }
    const { type, recipientEmail, bookingRef, activityTitle, slotLabel, participantCount } =
      parsed.data;
    const subjects: Record<string, string> = {
      booking_ticket: `Booking Confirmed (${bookingRef}) — ${activityTitle}`,
      supplier_booking_alert: `New Booking (${bookingRef}) — ${participantCount} guest(s)`,
      cancellation_customer: `Cancellation Recorded (${bookingRef}) — ${activityTitle}`,
      cancellation_supplier: `Booking Cancelled (${bookingRef}) — Capacity Released`,
    };
    res.json({
      recipientMasked: maskEmail(recipientEmail),
      subject: subjects[type] || `Update (${bookingRef})`,
      deliveryStatus: 'logged_sandbox',
      note: 'Sandbox log only — no external email sent.',
    });
  });

  app.post('/api/emails/send', requireAuth, async (req: AuthenticatedRequest, res) => {
    const parsed = emailSendSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid email request payload.' });
      return;
    }

    const safeSubject = parsed.data.subject.replace(/[\r\n]+/g, ' ').trim();
    const recipientMasked = maskEmail(parsed.data.to);

    if (!isResendConfigured()) {
      res.json({
        delivered: false,
        mode: 'sandbox_log_only',
        recipientMasked,
        subject: safeSubject,
        bookingRef: parsed.data.bookingRef || null,
        note: 'Transactional email provider not configured — recorded in sandbox mode only.',
      });
      return;
    }

    if (
      !req.authUser?.emailVerified ||
      !req.authUser.email ||
      parsed.data.to.toLowerCase() !== req.authUser.email.toLowerCase()
    ) {
      res.status(403).json({
        delivered: false,
        mode: 'restricted',
        error: 'Live email delivery is restricted to your own verified email address.',
      });
      return;
    }

    try {
      const apiKey = cleanEnvValue(process.env.EMAIL_PROVIDER_API_KEY).replace(/^Bearer\s+/i, '').trim();
      const fromAddress = cleanEnvValue(process.env.EMAIL_FROM);
      const providerRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [parsed.data.to],
          subject: safeSubject,
          text: parsed.data.text,
        }),
      });
      if (!providerRes.ok) {
        const errPayload = (await providerRes.json().catch(() => ({}))) as {
          message?: string;
          name?: string;
          statusCode?: number;
        };
        const reason = typeof errPayload.message === 'string' && errPayload.message.trim()
          ? errPayload.message.trim().slice(0, 240)
          : `HTTP ${providerRes.status}`;
        res.status(502).json({
          delivered: false,
          mode: 'resend_error',
          recipientMasked,
          error: `Email provider rejected the delivery request: ${reason}`,
        });
        return;
      }
      const data = (await providerRes.json()) as { id?: string };
      res.json({
        delivered: true,
        mode: 'resend_live',
        recipientMasked,
        messageId: data.id || null,
      });
    } catch {
      res.status(502).json({
        delivered: false,
        mode: 'resend_error',
        recipientMasked,
        error: 'Unable to reach email provider right now.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Rango Travel Guide server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
