import { useState } from 'react';
import { CalendarClock, Plus, Wrench } from 'lucide-react';
import type {
  ActivityOption,
  InventoryResource,
  ResourceType,
  SupplierRecord,
} from '../../types';
import {
  addMaintenanceBlock,
  checkSharedAvailabilityForDeparture,
  saveInventoryResource,
} from '../../lib/activityConfigService';
import { addDaysIsoDate, humanizeStatus, statusColorClasses } from '../../lib/format';

interface SharedInventoryPanelProps {
  supplier: SupplierRecord;
  resources: InventoryResource[];
  options?: ActivityOption[];
  onResourcesChange: (next: InventoryResource[]) => void;
}

export function SharedInventoryPanel({
  supplier,
  resources,
  options = [],
  onResourcesChange,
}: SharedInventoryPanelProps) {
  const [name, setName] = useState('');
  const [resType, setResType] = useState<ResourceType>('jet_ski');
  const [totalQty, setTotalQty] = useState('14');
  const [maxOcc, setMaxOcc] = useState('2');
  const [prepMin, setPrepMin] = useState('10');
  const [turnMin, setTurnMin] = useState('15');
  const [notes, setNotes] = useState('');

  // Maintenance block form
  const [mntResId, setMntResId] = useState(resources[0]?.resourceId || '');
  const [mntDate, setMntDate] = useState(() => addDaysIsoDate(1));
  const [mntStart, setMntStart] = useState('12:00');
  const [mntEnd, setMntEnd] = useState('14:00');
  const [mntQty, setMntQty] = useState('2');
  const [mntReason, setMntReason] = useState('Scheduled engine inspection');

  // Overlap simulator
  const [simOptionId, setSimOptionId] = useState(options[0]?.optionId || '');
  const [simDate, setSimDate] = useState(() => addDaysIsoDate(1));
  const [simTime, setSimTime] = useState('10:00');
  const [simGuests, setSimGuests] = useState('4');
  const [simResult, setSimResult] = useState<string>('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleCreateResource = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (name.trim().length < 2) {
      setError('Resource name is required.');
      return;
    }
    setBusy(true);
    try {
      const saved = await saveInventoryResource(supplier, {
        name: name.trim(),
        resourceType: resType,
        totalQuantity: Math.max(1, Number(totalQty) || 1),
        maxOccupancyPerUnit: Math.max(1, Number(maxOcc) || 1),
        defaultPrepMinutes: Math.max(0, Number(prepMin) || 0),
        defaultTurnaroundMinutes: Math.max(0, Number(turnMin) || 0),
        status: 'active',
        notes: notes.trim(),
        maintenanceBlocks: [],
      });
      const next = [...resources, saved];
      onResourcesChange(next);
      setName('');
      setNotes('');
      setMntResId(saved.resourceId);
      setNotice(`Added shared resource "${saved.name}" (${saved.totalQuantity} units).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save resource.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = resources.find((r) => r.resourceId === (mntResId || resources[0]?.resourceId));
    if (!res) {
      setError('Choose a resource first.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const blk = await addMaintenanceBlock(res, {
        dateLabel: mntDate,
        startTime: mntStart,
        endTime: mntEnd,
        quantityBlocked: Math.max(1, Number(mntQty) || 1),
        reason: mntReason.trim() || 'Maintenance block',
      });
      const next = resources.map((r) =>
        r.resourceId === res.resourceId
          ? { ...r, maintenanceBlocks: [...(r.maintenanceBlocks || []), blk] }
          : r,
      );
      onResourcesChange(next);
      setNotice(`Blocked ${blk.quantityBlocked} unit(s) of ${res.name} on ${mntDate} (${mntStart}–${mntEnd}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add maintenance block.');
    } finally {
      setBusy(false);
    }
  };

  const handleSimulate = async () => {
    const opt = options.find((o) => o.optionId === (simOptionId || options[0]?.optionId));
    if (!opt) {
      setSimResult('Add at least one option to run a live overlap check.');
      return;
    }
    setBusy(true);
    setSimResult('');
    try {
      const res = await checkSharedAvailabilityForDeparture({
        option: opt,
        resources,
        dateLabel: simDate,
        departureTime: simTime,
        participantCount: Math.max(1, Number(simGuests) || 1),
      });
      const details = res.perResource
        .map((p) => `${p.name}: ${p.available}/${p.total} free (${p.used} booked/blocked)`)
        .join(' · ');
      setSimResult(
        `${res.available ? 'AVAILABLE' : 'INSUFFICIENT'} — Window ${res.windowLabel} requires ${res.unitsRequired} unit(s) for ${simGuests} guest(s). ${details || 'No shared resource linked yet.'}`,
      );
    } catch (err) {
      setSimResult(err instanceof Error ? err.message : 'Check failed.');
    } finally {
      setBusy(false);
    }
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

      {/* Existing Shared Resources Table */}
      <div className="bg-white border border-[#e5dfd3] overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#e5dfd3] text-[#555e6b]">
            <tr>
              <th className="py-3 px-4 font-medium">Resource / Fleet</th>
              <th className="py-3 px-4 font-medium">Type</th>
              <th className="py-3 px-4 font-medium text-right">Total Units</th>
              <th className="py-3 px-4 font-medium text-right">Max / Unit</th>
              <th className="py-3 px-4 font-medium">Default Buffer</th>
              <th className="py-3 px-4 font-medium">Maintenance Blocks</th>
              <th className="py-3 px-4 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#e5dfd3]">
            {resources.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-[#555e6b]">
                  No shared physical resources added yet. Add your fleet (e.g., 14 jet skis, 4 boats, 6 SUVs) below.
                </td>
              </tr>
            ) : (
              resources.map((r) => (
                <tr key={r.resourceId}>
                  <td className="py-3 px-4">
                    <p className="font-semibold text-[#1e293b]">{r.name}</p>
                    {r.notes && <p className="text-[11px] text-[#555e6b] truncate max-w-[220px]">{r.notes}</p>}
                  </td>
                  <td className="py-3 px-4 text-[#555e6b]">{humanizeStatus(r.resourceType)}</td>
                  <td className="py-3 px-4 text-right font-mono font-semibold text-[#1e293b] tabular-nums">
                    {r.totalQuantity}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{r.maxOccupancyPerUnit}</td>
                  <td className="py-3 px-4 font-mono text-[11px] text-[#555e6b]">
                    {r.defaultPrepMinutes}m prep / {r.defaultTurnaroundMinutes}m turn
                  </td>
                  <td className="py-3 px-4 text-[11px] text-[#555e6b]">
                    {r.maintenanceBlocks?.length || 0} scheduled
                  </td>
                  <td className={`py-3 px-4 font-medium ${statusColorClasses(r.status)}`}>
                    {humanizeStatus(r.status)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Create Shared Resource Form */}
      <form onSubmit={handleCreateResource} className="bg-white border border-[#e5dfd3] p-5 space-y-4">
        <h3 className="text-sm font-semibold text-[#1e293b] inline-flex items-center gap-2">
          <Plus className="w-4 h-4 text-[#8b6d43]" />
          Add shared physical resource or fleet
        </h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="lg:col-span-2">
            <label className="block text-xs text-[#555e6b] mb-1">Resource name *</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Yamaha VX Jet Ski Fleet"
              className="w-full px-3 py-2 border border-[#e5dfd3] text-xs"
            />
          </div>
          <div>
            <label className="block text-xs text-[#555e6b] mb-1">Resource type</label>
            <select
              value={resType}
              onChange={(e) => setResType(e.target.value as ResourceType)}
              className="w-full px-3 py-2 border border-[#e5dfd3] text-xs bg-white"
            >
              <option value="jet_ski">Jet Ski Fleet</option>
              <option value="boat">Boat / Vessel</option>
              <option value="vehicle">Vehicle / 4x4</option>
              <option value="instructor">Instructor / Guide</option>
              <option value="equipment">Equipment</option>
              <option value="room">Room / Pavilion</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#555e6b] mb-1">Total quantity available</label>
            <input
              type="number"
              min="1"
              max="1000"
              value={totalQty}
              onChange={(e) => setTotalQty(e.target.value)}
              className="w-full px-3 py-2 border border-[#e5dfd3] font-mono text-xs"
            />
          </div>
          <div>
            <label className="block text-xs text-[#555e6b] mb-1">Max occupancy / unit</label>
            <input
              type="number"
              min="1"
              max="200"
              value={maxOcc}
              onChange={(e) => setMaxOcc(e.target.value)}
              className="w-full px-3 py-2 border border-[#e5dfd3] font-mono text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs text-[#555e6b] mb-1">Prep (m)</label>
              <input
                type="number"
                min="0"
                max="240"
                value={prepMin}
                onChange={(e) => setPrepMin(e.target.value)}
                className="w-full px-2.5 py-2 border border-[#e5dfd3] font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-[#555e6b] mb-1">Turn (m)</label>
              <input
                type="number"
                min="0"
                max="240"
                value={turnMin}
                onChange={(e) => setTurnMin(e.target.value)}
                className="w-full px-2.5 py-2 border border-[#e5dfd3] font-mono text-xs"
              />
            </div>
          </div>
        </div>
        <input
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Notes (e.g., Shared across 30m, 45m, and 60m tours; max 2 riders per jet ski)"
          className="w-full px-3 py-2 border border-[#e5dfd3] text-xs"
        />
        <button
          type="submit"
          disabled={busy}
          className="px-5 py-2 bg-[#1e293b] text-white text-xs font-medium hover:bg-[#0f172a] disabled:opacity-60"
        >
          Save Shared Resource
        </button>
      </form>

      {/* Maintenance Block + Live Overlap Check */}
      <div className="grid lg:grid-cols-2 gap-4">
        <form onSubmit={handleAddMaintenance} className="bg-white border border-[#e5dfd3] p-5 space-y-3">
          <h3 className="text-xs font-semibold text-[#1e293b] inline-flex items-center gap-1.5">
            <Wrench className="w-3.5 h-3.5 text-[#8b6d43]" />
            Schedule Maintenance Block
          </h3>
          <select
            value={mntResId || resources[0]?.resourceId || ''}
            onChange={(e) => setMntResId(e.target.value)}
            className="w-full px-3 py-2 border border-[#e5dfd3] text-xs bg-white"
          >
            {resources.map((r) => (
              <option key={r.resourceId} value={r.resourceId}>
                {r.name}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-3 gap-2">
            <input type="date" value={mntDate} onChange={(e) => setMntDate(e.target.value)} className="px-2 py-1.5 border border-[#e5dfd3] font-mono text-xs" />
            <input type="time" value={mntStart} onChange={(e) => setMntStart(e.target.value)} className="px-2 py-1.5 border border-[#e5dfd3] font-mono text-xs" />
            <input type="time" value={mntEnd} onChange={(e) => setMntEnd(e.target.value)} className="px-2 py-1.5 border border-[#e5dfd3] font-mono text-xs" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <input type="number" min="1" value={mntQty} onChange={(e) => setMntQty(e.target.value)} placeholder="Qty" className="px-2.5 py-1.5 border border-[#e5dfd3] font-mono text-xs" />
            <input value={mntReason} onChange={(e) => setMntReason(e.target.value)} placeholder="Reason" className="col-span-2 px-2.5 py-1.5 border border-[#e5dfd3] text-xs" />
          </div>
          <button
            type="submit"
            disabled={busy || resources.length === 0}
            className="px-4 py-1.5 border border-[#1e293b] text-xs font-medium text-[#1e293b] hover:bg-[#f7f5f0] disabled:opacity-50"
          >
            Add Maintenance Block
          </button>
        </form>

        <div className="bg-[#f7f5f0] border border-[#e5dfd3] p-5 space-y-3">
          <h3 className="text-xs font-semibold text-[#1e293b] inline-flex items-center gap-1.5">
            <CalendarClock className="w-3.5 h-3.5 text-[#8b6d43]" />
            Live Shared-Inventory Overlap Checker
          </h3>
          <select
            value={simOptionId || options[0]?.optionId || ''}
            onChange={(e) => setSimOptionId(e.target.value)}
            className="w-full px-3 py-2 border border-[#e5dfd3] text-xs bg-white"
          >
            {options.length === 0 ? (
              <option value="">No options yet</option>
            ) : (
              options.map((o) => (
                <option key={o.optionId} value={o.optionId}>
                  {o.name} ({o.durationMinutes}m + {o.prepMinutes}/{o.turnaroundMinutes}m buffer)
                </option>
              ))
            )}
          </select>
          <div className="grid grid-cols-3 gap-2">
            <input type="date" value={simDate} onChange={(e) => setSimDate(e.target.value)} className="px-2 py-1.5 border border-[#e5dfd3] bg-white font-mono text-xs" />
            <input type="time" value={simTime} onChange={(e) => setSimTime(e.target.value)} className="px-2 py-1.5 border border-[#e5dfd3] bg-white font-mono text-xs" />
            <input type="number" min="1" max="50" value={simGuests} onChange={(e) => setSimGuests(e.target.value)} placeholder="Guests" className="px-2 py-1.5 border border-[#e5dfd3] bg-white font-mono text-xs" />
          </div>
          <button
            type="button"
            disabled={busy || options.length === 0}
            onClick={handleSimulate}
            className="px-4 py-1.5 bg-[#1e293b] text-white text-xs font-medium hover:bg-[#0f172a] disabled:opacity-50"
          >
            Check Real Availability
          </button>
          {simResult && (
            <p className="text-[11px] font-mono bg-white border border-[#e5dfd3] p-2.5 text-[#1e293b]">
              {simResult}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
