import { QRCodeSVG } from 'qrcode.react';
import { Printer, X } from 'lucide-react';
import type { TicketRecord } from '../types';
import { Button, StatusBadge } from './ui';

interface TicketModalProps {
  ticket: TicketRecord;
  qrSignature?: string;
  onClose: () => void;
}

export function TicketModal({ ticket, qrSignature, onClose }: TicketModalProps) {
  const verifyPayload = JSON.stringify({
    t: ticket.ticketId,
    r: ticket.bookingRef,
    ...(qrSignature ? { s: qrSignature } : {}),
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-rtg-primary/60 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Booking QR ticket"
        className="w-full max-w-md rounded-2xl bg-rtg-surface border border-rtg-border shadow-xl p-7 relative"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close ticket"
          className="no-print absolute right-4 top-4 p-1.5 rounded-[6px] text-rtg-text-muted hover:text-rtg-text hover:bg-rtg-surface-subtle transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <p className="text-xs font-medium text-rtg-accent tracking-wide mb-1">
          Rango Travel Guide · E-Ticket
        </p>
        <h3 className="font-display text-2xl font-semibold text-rtg-text leading-tight mb-5 pr-8">
          {ticket.activityTitle}
        </h3>

        <div className="flex flex-col items-center justify-center rounded-xl border border-rtg-border py-6 mb-5 bg-rtg-canvas">
          <QRCodeSVG
            value={verifyPayload}
            size={172}
            level="M"
            fgColor="#17253a"
            bgColor="#f7f5f0"
          />
          <p className="mt-3 font-mono text-xs font-semibold text-rtg-text tabular-nums">
            {ticket.bookingRef}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-rtg-text-muted break-all text-center px-4">
            {ticket.ticketId}
          </p>
        </div>

        <dl className="grid grid-cols-2 gap-y-3 gap-x-4 text-xs mb-5">
          <div>
            <dt className="text-rtg-text-muted">Destination</dt>
            <dd className="font-medium text-rtg-text mt-0.5">{ticket.destination}</dd>
          </div>
          <div>
            <dt className="text-rtg-text-muted">Status</dt>
            <dd className="mt-0.5">
              <StatusBadge status={ticket.status} />
            </dd>
          </div>
          <div>
            <dt className="text-rtg-text-muted">Date &amp; Time</dt>
            <dd className="font-mono text-rtg-text mt-0.5 tabular-nums">
              {ticket.slotDateLabel} · {ticket.slotTimeLabel}
            </dd>
          </div>
          <div>
            <dt className="text-rtg-text-muted">Timezone</dt>
            <dd className="text-rtg-text mt-0.5">{ticket.timezone}</dd>
          </div>
          <div>
            <dt className="text-rtg-text-muted">Guests</dt>
            <dd className="font-mono text-rtg-text mt-0.5 tabular-nums">
              {ticket.participantCount}
            </dd>
          </div>
          <div>
            <dt className="text-rtg-text-muted">Operator</dt>
            <dd className="text-rtg-text mt-0.5">{ticket.supplierName}</dd>
          </div>
        </dl>

        <p className="text-[11px] text-rtg-text-muted mb-5 leading-relaxed">
          For privacy, this QR ticket intentionally excludes personal email and phone numbers.
          Present this code at the meeting point for operator check-in.
        </p>

        <div className="no-print flex items-center gap-3">
          <Button
            variant="primary"
            onClick={() => window.print()}
            leftIcon={<Printer className="w-3.5 h-3.5" />}
            className="flex-1"
          >
            Print / Save PDF
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}
