import { useState } from 'react';
import { Copy, Plus, Trash2, Wrench } from 'lucide-react';
import type {
  ActivityOption,
  ActivityRecord,
  CancellationPolicy,
  ConfirmationMethod,
  InventoryResource,
  PricingModel,
} from '../../types';
import {
  saveActivityOption,
  updateActivityOptionStatus,
} from '../../lib/activityConfigService';
import {
  formatAed,
  formatBps,
  formatDurationMinutes,
  humanizeStatus,
  statusColorClasses,
  WEEKDAY_SHORT,
} from '../../lib/format';

interface OptionsPricingPanelProps {
  activity: Pick<ActivityRecord, 'activityId' | 'supplierId' | 'supplierOwnerUid' | 'commissionBps'>;
  options: ActivityOption[];
  resources: InventoryResource[];
  unitLabel?: string;
  onChange: (next: ActivityOption[]) => void;
}

export function OptionsPricingPanel({
  activity,
  options,
  resources,
  unitLabel = 'unit',
  onChange,
}: OptionsPricingPanelProps) {
  const commissionBps = activity.commissionBps ?? 2500;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [durationMin, setDurationMin] = useState('60');
  const [prepMin, setPrepMin] = useState('10');
  const [turnaroundMin, setTurnaroundMin] = useState('15');
  const [priceAed, setPriceAed] = useState('500');
  const [pricingModel, setPricingModel] = useState<PricingModel>('per_unit');
  const [participantsPerUnit, setParticipantsPerUnit] = useState('2');
  const [minPax, setMinPax] = useState('1');
  const [maxPax, setMaxPax] = useState('10');
  const [capPerDep, setCapPerDep] = useState('28');
  const [selectedResourceIds, setSelectedResourceIds] = useState<string[]>(
    resources[0] ? [resources[0].resourceId] : [],
  );
  const [timesText, setTimesText] = useState('09:00, 10:30, 13:30, 15:30');
  const [availableDays, setAvailableDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [cutoffMin, setCutoffMin] = useState('60');
  const [policy, setPolicy] = useState<CancellationPolicy>('flexible_24h');
  const [confirmMethod, setConfirmMethod] = useState<ConfirmationMethod>('instant');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setDesc('');
    setDurationMin('60');
    setPrepMin('10');
    setTurnaroundMin('15');
    setPriceAed('500');
    setPricingModel('per_unit');
    setParticipantsPerUnit('2');
    setMinPax('1');
    setMaxPax('10');
    setCapPerDep('28');
    setSelectedResourceIds(resources[0] ? [resources[0].resourceId] : []);
    setTimesText('09:00, 10:30, 13:30, 15:30');
    setAvailableDays([0, 1, 2, 3, 4, 5, 6]);
    setCutoffMin('60');
    setPolicy('flexible_24h');
    setConfirmMethod('instant');
  };

  const loadForEdit = (opt: ActivityOption) => {
    setEditingId(opt.optionId);
    setName(opt.name);
    setDesc(opt.description || '');
    setDurationMin(String(opt.durationMinutes));
    setPrepMin(String(opt.prepMinutes));
    setTurnaroundMin(String(opt.turnaroundMinutes));
    setPriceAed(String(opt.priceMinor / 100));
    setPricingModel(opt.pricingModel);
    setParticipantsPerUnit(String(opt.participantsPerUnit));
    setMinPax(String(opt.minParticipants));
    setMaxPax(String(opt.maxParticipants));
    setCapPerDep(String(opt.capacityPerDeparture));
    setSelectedResourceIds(opt.resourceIds || []);
    setTimesText((opt.departureTimes || []).join(', '));
    setAvailableDays(opt.availableDays || [0, 1, 2, 3, 4, 5, 6]);
    setCutoffMin(String(opt.bookingCutoffMinutes));
    setPolicy(opt.cancellationPolicy);
    setConfirmMethod(opt.confirmationMethod);
  };

  const previewMinor = Math.max(0, Math.round(Number(priceAed || 0) * 100));
  const previewCommMinor = Math.round((previewMinor * commissionBps) / 10_000);
  const previewNetMinor = Math.max(0, previewMinor - previewCommMinor);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (name.trim().length < 2) {
      setError('Option name must be at least 2 characters.');
      return;
    }
    const priceMinor = Math.round(Number(priceAed) * 100);
    if (!Number.isFinite(priceMinor) || priceMinor <= 0) {
      setError('Enter a valid positive AED price.');
      return;
    }
    const departureTimes = timesText
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^\d{2}:\d{2}$/.test(s));

    setBusy(true);
    try {
      const saved = await saveActivityOption(activity, {
        ...(editingId ? { optionId: editingId } : {}),
        name: name.trim(),
        description: desc.trim(),
        durationMinutes: Math.max(15, Number(durationMin) || 60),
        prepMinutes: Math.max(0, Number(prepMin) || 0),
        turnaroundMinutes: Math.max(0, Number(turnaroundMin) || 0),
        priceMinor,
        pricingModel,
        participantsPerUnit: Math.max(1, Number(participantsPerUnit) || 1),
        minParticipants: Math.max(1, Number(minPax) || 1),
        maxParticipants: Math.max(1, Number(maxPax) || 10),
        capacityPerDeparture: Math.max(1, Number(capPerDep) || 10),
        resourceIds: selectedResourceIds,
        unitsRequiredPerBooking: 1,
        availableDays,
        departureTimes: departureTimes.length ? departureTimes : ['09:00', '11:00', '15:00'],
        blockedDates: [],
        bookingCutoffMinutes: Math.max(0, Number(cutoffMin) || 60),
        cancellationPolicy: policy,
        confirmationMethod: confirmMethod,
        status: 'active',
        sortOrder: editingId
          ? options.find((o) => o.optionId === editingId)?.sortOrder ?? options.length
          : options.length,
      });

      const exists = options.some((o) => o.optionId === saved.optionId);
      const next = exists
        ? options.map((o) => (o.optionId === saved.optionId ? saved : o))
        : [...options, saved];
      onChange(next);
      setNotice(editingId ? `Updated option "${saved.name}".` : `Added option "${saved.name}".`);
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save option.');
    } finally {
      setBusy(false);
    }
  };

  const handleDuplicate = async (opt: ActivityOption) => {
    setBusy(true);
    setError('');
    try {
      const dup = await saveActivityOption(activity, {
        ...opt,
        optionId: undefined,
        name: `${opt.name} (Copy)`,
        status: 'inactive',
        sortOrder: options.length,
      });
      onChange([...options, dup]);
      setNotice(`Duplicated "${opt.name}" as inactive copy.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Duplicate failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (opt: ActivityOption, status: ActivityOption['status']) => {
    setError('');
    try {
      await updateActivityOptionStatus(opt, status);
      onChange(options.map((o) => (o.optionId === opt.optionId ? { ...o, status } : o)));
      setNotice(`Option "${opt.name}" is now ${humanizeStatus(status)}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const toggleDay = (d: number) => {
    setAvailableDays((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort(),
    );
  };

  const toggleResource = (id: string) => {
    setSelectedResourceIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="border border-[#b91c1c]/30 bg-[#fef2f2] px-3.5 py-2.5 text-xs text-[#991b1b]">
          {error}
        </div>
      )}
      {notice && (
        <div className="border border-[#166534]/30 bg-[#f0fdf4] px-3.5 py-2.5 text-xs text-[#166534]">
          {notice}
        </div>
      )}

      {/* Existing Options List */}
      <div className="bg-white border border-[#e5dfd3] overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#e5dfd3] text-[#555e6b]">
            <tr>
              <th className="py-3 px-4 font-medium">Option Name</th>
              <th className="py-3 px-4 font-medium">Duration + Buffer</th>
              <th className="py-3 px-4 font-medium">Shared Resources</th>
              <th className="py-3 px-4 font-medium text-right">Customer Price</th>
              <th className="py-3 px-4 font-medium text-right">Fee ({formatBps(commissionBps)})</th>
              <th className="py-3 px-4 font-medium text-right">Supplier Net</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#e5dfd3]">
            {options.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-[#555e6b]">
                  No bookable options created yet. Add your first option below (e.g., 30 min, 45 min, 60 min).
                </td>
              </tr>
            ) : (
              options.map((o) => {
                const comm = Math.round((o.priceMinor * commissionBps) / 10_000);
                const net = Math.max(0, o.priceMinor - comm);
                const resNames = (o.resourceIds || [])
                  .map((rid) => resources.find((r) => r.resourceId === rid)?.name || rid)
                  .join(', ');
                return (
                  <tr key={o.optionId} className="hover:bg-[#f7f5f0]/50">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#1e293b]">{o.name}</p>
                      <p className="text-[11px] text-[#555e6b]">
                        {humanizeStatus(o.pricingModel)} · max {o.participantsPerUnit}/{unitLabel} ·{' '}
                        {o.departureTimes?.length || 0} daily slot(s)
                      </p>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#555e6b]">
                      {formatDurationMinutes(o.durationMinutes)}
                      <span className="block text-[10px]">
                        +{o.prepMinutes}m prep / +{o.turnaroundMinutes}m turn
                      </span>
                    </td>
                    <td className="py-3 px-4 text-[#555e6b] max-w-[180px] truncate">
                      {resNames || 'Independent counter'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#1e293b]">
                      {formatAed(o.priceMinor)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#b45309]">
                      {formatAed(comm)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#166534]">
                      {formatAed(net)}
                    </td>
                    <td className={`py-3 px-4 font-medium ${statusColorClasses(o.status)}`}>
                      {humanizeStatus(o.status)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => loadForEdit(o)}
                        className="text-[#1e293b] font-medium hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicate(o)}
                        className="text-[#8b6d43] hover:underline inline-flex items-center gap-0.5"
                        title="Duplicate option"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                      {o.status === 'active' ? (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(o, 'inactive')}
                          className="text-[#b45309] hover:underline"
                        >
                          Pause
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(o, 'active')}
                          className="text-[#166534] hover:underline"
                        >
                          Activate
                        </button>
                      )}
                      {o.status !== 'archived' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(o, 'archived')}
                          className="text-[#b91c1c] hover:underline"
                          title="Archive option"
                        >
                          <Trash2 className="w-3 h-3 inline" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Add / Edit Option Form */}
      <form onSubmit={handleSave} className="bg-white border border-[#e5dfd3] p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-[#e5dfd3] pb-3">
          <h3 className="text-sm font-semibold text-[#1e293b] inline-flex items-center gap-2">
            <Plus className="w-4 h-4 text-[#8b6d43]" />
            {editingId ? 'Edit bookable option' : 'Add bookable option'}
          </h3>
          {editingId && (
            <button type="button" onClick={resetForm} className="text-xs underline text-[#555e6b]">
              Cancel edit
            </button>
          )}
        </div>

        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#1e293b] mb-1">Option name *</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="60 Minutes – Burj Al Arab & Atlantis"
              className="w-full px-3 py-2 border border-[#e5dfd3] text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#1e293b] mb-1">Pricing model</label>
            <select
              value={pricingModel}
              onChange={(e) => setPricingModel(e.target.value as PricingModel)}
              className="w-full px-3 py-2 border border-[#e5dfd3] text-xs bg-white"
            >
              <option value="per_unit">Per {unitLabel} (e.g., per jet ski / vehicle / boat)</option>
              <option value="per_person">Per person</option>
              <option value="per_group">Per private group</option>
              <option value="tiered">Tiered rate</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-[#1e293b] mb-1">Option description</label>
            <input
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder="Describe the route, highlights, or what makes this option distinct."
              className="w-full px-3 py-2 border border-[#e5dfd3] text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs text-[#555e6b] mb-1">Duration (min)</label>
            <input
              type="number"
              min="15"
              max="1440"
              value={durationMin}
              onChange={(e) => setDurationMin(e.target.value)}
              className="w-full px-3 py-2 border border-[#e5dfd3] font-mono text-xs"
            />
          </div>
          <div>
            <label className="block text-xs text-[#555e6b] mb-1">Prep time (min)</label>
            <input
              type="number"
              min="0"
              max="240"
              value={prepMin}
              onChange={(e) => setPrepMin(e.target.value)}
              className="w-full px-3 py-2 border border-[#e5dfd3] font-mono text-xs"
            />
          </div>
          <div>
            <label className="block text-xs text-[#555e6b] mb-1">Turnaround (min)</label>
            <input
              type="number"
              min="0"
              max="240"
              value={turnaroundMin}
              onChange={(e) => setTurnaroundMin(e.target.value)}
              className="w-full px-3 py-2 border border-[#e5dfd3] font-mono text-xs"
            />
          </div>
          <div>
            <label className="block text-xs text-[#555e6b] mb-1">
              Selling price (AED · incl. taxes &amp; fees)
            </label>
            <input
              type="number"
              min="1"
              step="1"
              value={priceAed}
              onChange={(e) => setPriceAed(e.target.value)}
              className="w-full px-3 py-2 border border-[#e5dfd3] font-mono text-xs font-semibold"
            />
          </div>
        </div>

        {/* Live Commission Breakdown (Read-only admin-controlled rate!) */}
        <div className="bg-[#f7f5f0] border border-[#e5dfd3] px-4 py-3 grid sm:grid-cols-4 gap-3 text-xs">
          <div>
            <p className="text-[11px] text-[#555e6b]">Customer Price (incl. taxes &amp; fees)</p>
            <p className="font-mono font-semibold text-[#1e293b]">{formatAed(previewMinor)}</p>
          </div>
          <div>
            <p className="text-[11px] text-[#555e6b]">Admin Commission Rate</p>
            <p className="font-mono font-semibold text-[#1e293b]">{formatBps(commissionBps)} (locked)</p>
          </div>
          <div>
            <p className="text-[11px] text-[#555e6b]">Platform Earnings</p>
            <p className="font-mono font-semibold text-[#b45309]">{formatAed(previewCommMinor)}</p>
          </div>
          <div>
            <p className="text-[11px] text-[#555e6b]">Supplier Net Earnings</p>
            <p className="font-mono font-semibold text-[#166534]">{formatAed(previewNetMinor)}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs text-[#555e6b] mb-1">Max guests / {unitLabel}</label>
            <input
              type="number"
              min="1"
              max="100"
              value={participantsPerUnit}
              onChange={(e) => setParticipantsPerUnit(e.target.value)}
              className="w-full px-3 py-2 border border-[#e5dfd3] font-mono text-xs"
            />
          </div>
          <div>
            <label className="block text-xs text-[#555e6b] mb-1">Min guests</label>
            <input
              type="number"
              min="1"
              max="100"
              value={minPax}
              onChange={(e) => setMinPax(e.target.value)}
              className="w-full px-3 py-2 border border-[#e5dfd3] font-mono text-xs"
            />
          </div>
          <div>
            <label className="block text-xs text-[#555e6b] mb-1">Max guests / booking</label>
            <input
              type="number"
              min="1"
              max="200"
              value={maxPax}
              onChange={(e) => setMaxPax(e.target.value)}
              className="w-full px-3 py-2 border border-[#e5dfd3] font-mono text-xs"
            />
          </div>
          <div>
            <label className="block text-xs text-[#555e6b] mb-1">Cutoff (min before)</label>
            <input
              type="number"
              min="0"
              max="10080"
              value={cutoffMin}
              onChange={(e) => setCutoffMin(e.target.value)}
              className="w-full px-3 py-2 border border-[#e5dfd3] font-mono text-xs"
            />
          </div>
        </div>

        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#1e293b] mb-1">
              Daily departure times (GST, comma-separated)
            </label>
            <input
              value={timesText}
              onChange={(e) => setTimesText(e.target.value)}
              placeholder="09:00, 10:30, 13:30, 15:30"
              className="w-full px-3 py-2 border border-[#e5dfd3] font-mono text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#555e6b] mb-1">Cancellation policy</label>
              <select
                value={policy}
                onChange={(e) => setPolicy(e.target.value as CancellationPolicy)}
                className="w-full px-3 py-2 border border-[#e5dfd3] text-xs bg-white"
              >
                <option value="flexible_24h">Flexible · 24h</option>
                <option value="moderate_48h">Moderate · 48h</option>
                <option value="non_refundable">Non-refundable</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#555e6b] mb-1">Confirmation</label>
              <select
                value={confirmMethod}
                onChange={(e) => setConfirmMethod(e.target.value as ConfirmationMethod)}
                className="w-full px-3 py-2 border border-[#e5dfd3] text-xs bg-white"
              >
                <option value="instant">Instant confirmation</option>
                <option value="manual">Manual review</option>
              </select>
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs text-[#555e6b] mb-1.5">Operating days for this option</label>
          <div className="flex flex-wrap gap-1.5">
            {WEEKDAY_SHORT.map((lbl, idx) => {
              const active = availableDays.includes(idx);
              return (
                <button
                  key={lbl}
                  type="button"
                  onClick={() => toggleDay(idx)}
                  className={`px-3 py-1 text-xs border transition-colors ${
                    active
                      ? 'bg-[#1e293b] text-white border-[#1e293b]'
                      : 'bg-white text-[#555e6b] border-[#e5dfd3] hover:border-[#8b6d43]'
                  }`}
                >
                  {lbl}
                </button>
              );
            })}
          </div>
        </div>

        {resources.length > 0 && (
          <div>
            <label className="text-xs font-medium text-[#1e293b] mb-1.5 inline-flex items-center gap-1.5">
              <Wrench className="w-3.5 h-3.5 text-[#8b6d43]" />
              Link shared equipment / fleet resources (prevents overselling overlapping durations)
            </label>
            <div className="flex flex-wrap gap-2">
              {resources.map((r) => {
                const checked = selectedResourceIds.includes(r.resourceId);
                return (
                  <button
                    key={r.resourceId}
                    type="button"
                    onClick={() => toggleResource(r.resourceId)}
                    className={`px-3 py-1.5 border text-xs transition-colors ${
                      checked
                        ? 'border-[#1e293b] bg-[#f7f5f0] font-semibold text-[#1e293b]'
                        : 'border-[#e5dfd3] text-[#555e6b] hover:border-[#8b6d43]'
                    }`}
                  >
                    {checked ? '✓ ' : ''}{r.name} ({r.totalQuantity} units)
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="px-5 py-2.5 bg-[#1e293b] text-white text-xs font-medium hover:bg-[#0f172a] disabled:opacity-60"
        >
          {busy ? 'Saving option…' : editingId ? 'Save Option Changes' : 'Add Option'}
        </button>
      </form>
    </div>
  );
}
