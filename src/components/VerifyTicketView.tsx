import { useState } from 'react';
import { QrCode, Search, ShieldCheck } from 'lucide-react';
import type { TicketRecord } from '../types';
import { lookupPublicTicket } from '../lib/marketplaceService';
import { Alert, Button, Card, StatusBadge } from './ui';

export function VerifyTicketView() {
  const [ticketInput, setTicketInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<TicketRecord | null>(null);
  const [signatureState, setSignatureState] = useState<'none' | 'verified' | 'invalid'>('none');
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState('');

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setResult(null);
    setSignatureState('none');
    setSearched(false);

    let cleanId = ticketInput.trim();
    let parsedSig = '';
    let parsedRef = '';
    if (cleanId.startsWith('{')) {
      try {
        const parsed = JSON.parse(cleanId) as { t?: string; r?: string; s?: string };
        if (parsed.t) cleanId = parsed.t;
        if (parsed.r) parsedRef = parsed.r;
        if (parsed.s) parsedSig = parsed.s;
      } catch {
        // Keep raw input
      }
    }

    if (cleanId.length < 12) {
      setError('Enter a valid non-guessable ticket ID (starts with tkt_...) or QR JSON payload.');
      return;
    }

    setLoading(true);
    try {
      const t = await lookupPublicTicket(cleanId);
      setResult(t);
      setSearched(true);

      if (t && parsedSig && /^[a-f0-9]{24}$/.test(parsedSig)) {
        const res = await fetch('/api/tickets/verify-signature', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ticketId: cleanId,
            bookingRef: parsedRef || t.bookingRef,
            signature: parsedSig,
          }),
        }).catch(() => null);
        if (res && res.ok) {
          const sigJson = (await res.json()) as { valid?: boolean };
          setSignatureState(sigJson.valid ? 'verified' : 'invalid');
        } else {
          setSignatureState('invalid');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify ticket.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto px-6 py-16">
      <div className="text-center mb-8">
        <div className="w-12 h-12 rounded-2xl bg-rtg-accent-soft text-rtg-accent flex items-center justify-center mx-auto mb-4">
          <QrCode className="w-6 h-6" aria-hidden="true" />
        </div>
        <h1 className="font-display text-4xl font-semibold text-rtg-text">Ticket Verification</h1>
        <p className="text-sm text-rtg-text-secondary mt-2 leading-relaxed">
          Paste a ticket ID or scanned QR payload to check validity and HMAC authenticity. No guest
          email, phone, or payment details are exposed here.
        </p>
      </div>

      <form onSubmit={handleVerify} className="flex flex-col sm:flex-row gap-2 mb-6">
        <input
          type="text"
          value={ticketInput}
          onChange={(e) => setTicketInput(e.target.value)}
          placeholder='tkt_xxxxxxxxxxxxxxxx or {"t":"tkt_...","r":"RTG-...","s":"..."}'
          aria-label="Ticket ID or scanned QR payload"
          className="flex-1 px-4 py-2.5 rounded-[6px] bg-rtg-surface border border-rtg-border font-mono text-xs sm:text-sm text-rtg-text focus:outline-none focus:border-rtg-accent"
        />
        <Button
          type="submit"
          variant="primary"
          loading={loading}
          leftIcon={<Search className="w-4 h-4" />}
        >
          Verify
        </Button>
      </form>

      {error && (
        <Alert tone="error" className="mb-4" onDismiss={() => setError('')}>
          {error}
        </Alert>
      )}

      {searched && !result && !error && (
        <Card className="text-center text-sm text-rtg-text-secondary">
          No ticket found matching that identifier.
        </Card>
      )}

      {result && (
        <Card className="space-y-4">
          <div className="flex items-center justify-between gap-3 border-b border-rtg-border pb-3">
            <span className="font-mono text-sm font-semibold text-rtg-text">
              {result.bookingRef}
            </span>
            <StatusBadge status={result.status} />
          </div>

          <h2 className="font-display text-2xl font-semibold text-rtg-text">
            {result.activityTitle}
          </h2>

          {signatureState === 'verified' && (
            <div className="rounded-[6px] border border-rtg-success-border bg-rtg-success-soft px-3 py-2 text-xs text-rtg-success inline-flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              Cryptographic QR HMAC signature verified
            </div>
          )}

          {signatureState === 'invalid' && (
            <Alert tone="warning">
              QR signature could not be verified (key may have rotated or payload altered). Confirm
              booking status in the Supplier Portal before check-in.
            </Alert>
          )}

          <dl className="grid grid-cols-2 gap-4 text-xs pt-1">
            <div>
              <dt className="text-rtg-text-muted">Operator</dt>
              <dd className="text-rtg-text font-medium mt-0.5">{result.supplierName}</dd>
            </div>
            <div>
              <dt className="text-rtg-text-muted">Destination</dt>
              <dd className="text-rtg-text font-medium mt-0.5">{result.destination}</dd>
            </div>
            <div>
              <dt className="text-rtg-text-muted">Departure</dt>
              <dd className="font-mono text-rtg-text mt-0.5 tabular-nums">
                {result.slotDateLabel} · {result.slotTimeLabel}
              </dd>
            </div>
            <div>
              <dt className="text-rtg-text-muted">Guests</dt>
              <dd className="font-mono text-rtg-text mt-0.5 tabular-nums">
                {result.participantCount}
              </dd>
            </div>
          </dl>
        </Card>
      )}
    </div>
  );
}
