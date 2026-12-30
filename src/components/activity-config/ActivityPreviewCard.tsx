import { useState } from 'react';
import { Calendar, Check, Clock, MapPin, ShieldCheck, Users, X } from 'lucide-react';
import type {
  ActivityMediaItem,
  ActivityOption,
  ActivityRecord,
  InventoryResource,
} from '../../types';
import {
  formatAed,
  formatBps,
  formatDurationMinutes,
  getVideoEmbedUrl,
  humanizeStatus,
  policyLabel,
  safeHttpUrl,
} from '../../lib/format';
import { SafeImage } from '../SafeImage';

interface ActivityPreviewCardProps {
  activity: Partial<ActivityRecord>;
  options: ActivityOption[];
  media: ActivityMediaItem[];
  resources?: InventoryResource[];
  showEarningsHint?: boolean;
  onClose?: () => void;
}

export function ActivityPreviewCard({
  activity,
  options,
  media,
  resources = [],
  showEarningsHint = false,
  onClose,
}: ActivityPreviewCardProps) {
  const [selectedOptIdx, setSelectedOptIdx] = useState(0);
  const activeOptions = options.filter((o) => o.status !== 'archived');
  const selectedOpt = activeOptions[selectedOptIdx] || activeOptions[0];
  const images = media.filter((m) => m.type === 'image');
  const videos = media.filter((m) => m.type === 'video');
  const featured =
    images.find((m) => m.isFeatured)?.url || images[0]?.url || activity.imageUrl || '';
  const commBps = activity.commissionBps ?? 2500;
  const displayPrice = selectedOpt?.priceMinor ?? activity.basePriceMinor ?? 0;

  return (
    <div className="bg-[#f7f5f0] border border-[#e5dfd3] overflow-hidden">
      <div className="bg-[#1e293b] text-white px-5 py-3 flex items-center justify-between">
        <div>
          <p className="text-[11px] text-white/65 uppercase tracking-wider">
            Customer-Facing Preview · {humanizeStatus(activity.status || 'draft')}
          </p>
          <p className="text-xs text-[#e5dfd3]">{activity.title || 'Untitled Activity'}</p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-white/75 hover:text-white"
            aria-label="Close preview"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="p-5 md:p-6 grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-5">
          <div className="aspect-[16/10] bg-[#efeae0] border border-[#e5dfd3] overflow-hidden">
            {featured ? (
              <SafeImage
                src={featured}
                alt={activity.title || 'Preview'}
                fallbackLabel={activity.title || 'Activity preview'}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-xs text-[#555e6b]">
                No featured image uploaded yet
              </div>
            )}
          </div>

          {images.length > 1 && (
            <div className="grid grid-cols-4 gap-2">
              {images.slice(0, 4).map((img) => (
                <div key={img.mediaId} className="aspect-[4/3] border border-[#e5dfd3] overflow-hidden bg-white">
                  <SafeImage
                    src={img.url}
                    alt={img.altText || img.caption || ''}
                    fallbackLabel="Photo"
                    className="w-full h-full object-cover"
                  />
                </div>
              ))}
            </div>
          )}

          {videos.length > 0 && (
            <div className="space-y-2">
              {videos.slice(0, 1).map((vid) => {
                const embed = getVideoEmbedUrl(vid.url);
                return embed ? (
                  <div key={vid.mediaId} className="aspect-video border border-[#e5dfd3] bg-black">
                    <iframe
                      src={embed}
                      title={vid.caption || 'Activity video'}
                      className="w-full h-full"
                      allowFullScreen
                    />
                  </div>
                ) : (
                  <a
                    key={vid.mediaId}
                    href={safeHttpUrl(vid.url)}
                    target="_blank"
                    rel="noreferrer"
                    className="block text-xs text-[#8b6d43] underline"
                  >
                    Watch video: {vid.caption || vid.url}
                  </a>
                );
              })}
            </div>
          )}

          <div>
            <p className="text-xs text-[#555e6b] mb-1">
              {activity.destination || 'Dubai'} · {activity.category || 'Water'} · Operated by{' '}
              {activity.supplierName || 'Your Business'}
            </p>
            <h2 className="font-display text-3xl text-[#1e293b] leading-tight">
              {activity.title || 'Untitled Activity'}
            </h2>
            {activity.subtitle && (
              <p className="text-sm text-[#555e6b] mt-1">{activity.subtitle}</p>
            )}
            <p className="text-sm text-[#1e293b]/90 leading-relaxed mt-3 whitespace-pre-line">
              {activity.description || 'No description added yet.'}
            </p>
            {activity.richDescription && (
              <p className="text-sm text-[#1e293b]/85 leading-relaxed mt-3 whitespace-pre-line">
                {activity.richDescription}
              </p>
            )}
          </div>

          {(activity.highlights?.length || 0) > 0 && (
            <div className="bg-white border border-[#e5dfd3] p-4">
              <p className="text-xs font-semibold text-[#1e293b] mb-2">Highlights</p>
              <ul className="space-y-1.5 text-xs text-[#1e293b]">
                {activity.highlights!.map((h, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-[#8b6d43] mt-0.5 shrink-0" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            {(activity.inclusions?.length || 0) > 0 && (
              <div className="bg-white border border-[#e5dfd3] p-4">
                <p className="text-xs font-semibold text-[#166534] mb-2">Included</p>
                <ul className="space-y-1 text-xs text-[#1e293b]">
                  {activity.inclusions!.map((inc, i) => (
                    <li key={i}>+ {inc}</li>
                  ))}
                </ul>
              </div>
            )}
            {(activity.exclusions?.length || 0) > 0 && (
              <div className="bg-white border border-[#e5dfd3] p-4">
                <p className="text-xs font-semibold text-[#b91c1c] mb-2">Excluded</p>
                <ul className="space-y-1 text-xs text-[#555e6b]">
                  {activity.exclusions!.map((exc, i) => (
                    <li key={i}>− {exc}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="bg-white border border-[#e5dfd3] p-4 grid sm:grid-cols-2 gap-3 text-xs">
            <div className="flex items-start gap-2">
              <MapPin className="w-4 h-4 text-[#8b6d43] mt-0.5 shrink-0" />
              <div>
                <p className="font-semibold text-[#1e293b]">Meeting point</p>
                <p className="text-[#555e6b]">{activity.meetingPoint || activity.location?.address || 'Not set'}</p>
                {activity.location?.lat != null && activity.location?.lng != null && (
                  <p className="font-mono text-[11px] text-[#555e6b] mt-0.5">
                    {activity.location.lat.toFixed(4)}, {activity.location.lng.toFixed(4)}
                  </p>
                )}
              </div>
            </div>
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-[#8b6d43] mt-0.5 shrink-0" />
              <div>
                <p className="font-semibold text-[#1e293b]">Cancellation</p>
                <p className="text-[#555e6b]">
                  {activity.cancellationConfig?.summary ||
                    policyLabel(activity.cancellationPolicy || 'flexible_24h')}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-[#e5dfd3] p-5 space-y-4">
          <div className="border-b border-[#e5dfd3] pb-3">
            <p className="text-[11px] text-[#555e6b]">From</p>
            <p className="font-mono text-2xl font-semibold text-[#1e293b] tabular-nums">
              {formatAed(displayPrice)}
            </p>
            <p className="text-[11px] text-[#555e6b]">
              {selectedOpt?.pricingModel === 'per_unit'
                ? `per ${activity.bookingRequirements?.unitLabel || 'unit'} (up to ${selectedOpt.participantsPerUnit} guests)`
                : selectedOpt?.pricingModel === 'per_group'
                  ? 'per private group'
                  : 'per guest'}{' '}
              · All taxes &amp; fees included
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-[#1e293b]">
              Bookable Options ({activeOptions.length})
            </p>
            {activeOptions.length === 0 ? (
              <p className="text-xs text-[#555e6b] border border-[#e5dfd3] bg-[#f7f5f0]/50 p-3">
                No options configured yet.
              </p>
            ) : (
              activeOptions.map((opt, idx) => (
                <button
                  key={opt.optionId}
                  type="button"
                  onClick={() => setSelectedOptIdx(idx)}
                  className={`w-full text-left p-3 border transition-colors ${
                    selectedOptIdx === idx
                      ? 'border-[#1e293b] bg-[#f7f5f0]'
                      : 'border-[#e5dfd3] hover:border-[#8b6d43]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 text-xs font-semibold text-[#1e293b]">
                    <span>{opt.name}</span>
                    <span className="font-mono tabular-nums shrink-0">{formatAed(opt.priceMinor)}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#555e6b] mt-1">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatDurationMinutes(opt.durationMinutes)}
                    </span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3 h-3" />
                      Up to {opt.participantsPerUnit}/{activity.bookingRequirements?.unitLabel || 'unit'}
                    </span>
                    <span>·</span>
                    <span>{humanizeStatus(opt.confirmationMethod)}</span>
                  </div>
                  {opt.departureTimes?.length > 0 && (
                    <div className="flex items-center gap-1 text-[11px] text-[#8b6d43] mt-1.5 font-mono">
                      <Calendar className="w-3 h-3 shrink-0" />
                      <span className="truncate">{opt.departureTimes.join(' · ')}</span>
                    </div>
                  )}
                </button>
              ))
            )}
          </div>

          {resources.length > 0 && (
            <div className="border-t border-[#e5dfd3] pt-3 text-[11px] text-[#555e6b] space-y-1">
              <p className="font-semibold text-[#1e293b]">Shared Resources Linked</p>
              {resources.map((r) => (
                <p key={r.resourceId}>
                  {r.name} — <span className="font-mono">{r.totalQuantity}</span> unit(s), max{' '}
                  {r.maxOccupancyPerUnit}/unit
                </p>
              ))}
            </div>
          )}

          {showEarningsHint && displayPrice > 0 && (
            <div className="border-t border-[#e5dfd3] pt-3 text-[11px] space-y-1">
              <p className="font-semibold text-[#1e293b]">Per-Booking Commission Snapshot</p>
              <div className="flex justify-between text-[#555e6b]">
                <span>Customer price</span>
                <span className="font-mono">{formatAed(displayPrice)}</span>
              </div>
              <div className="flex justify-between text-[#555e6b]">
                <span>Platform fee ({formatBps(commBps)})</span>
                <span className="font-mono">
                  {formatAed(Math.round((displayPrice * commBps) / 10_000))}
                </span>
              </div>
              <div className="flex justify-between font-semibold text-[#166534]">
                <span>Supplier earnings</span>
                <span className="font-mono">
                  {formatAed(displayPrice - Math.round((displayPrice * commBps) / 10_000))}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
