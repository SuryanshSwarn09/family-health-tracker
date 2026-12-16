import {
  VITAL_CONTEXTS,
  displayUnitLabel,
  type VitalReadingDto,
  type VitalTypeDto,
} from '@fht/shared';
import { AlertTriangle, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, apiRequest } from '../lib/api';

const CONTEXT_LABELS: Record<string, string> = {
  morning: 'Morning',
  evening: 'Evening',
  before_medicine: 'Before medicine',
  after_medicine: 'After medicine',
  resting: 'Resting',
  after_activity: 'After activity',
  other: 'Other',
};

function toLocalDateTimeInput(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export interface CrisisBannerInfo {
  message: string;
  emergencyNote: string;
}

export function AddVitalModal({
  open,
  types,
  initialVitalKey = 'blood_pressure',
  editing,
  onClose,
  onSaved,
}: {
  open: boolean;
  types: VitalTypeDto[];
  initialVitalKey?: string;
  editing?: VitalReadingDto | null;
  onClose: () => void;
  onSaved: (reading: VitalReadingDto, crisis: CrisisBannerInfo | null) => void;
}) {
  const [selectedTypeId, setSelectedTypeId] = useState('');
  const [valuePrimary, setValuePrimary] = useState('');
  const [valueSecondary, setValueSecondary] = useState('');
  const [pulse, setPulse] = useState('');
  const [unit, setUnit] = useState('');
  const [measuredAt, setMeasuredAt] = useState(toLocalDateTimeInput());
  const [context, setContext] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rangeWarnings, setRangeWarnings] = useState<string[] | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setRangeWarnings(null);
    if (editing) {
      setSelectedTypeId(editing.vitalTypeId);
      setValuePrimary(String(editing.valuePrimary));
      setValueSecondary(editing.valueSecondary !== null ? String(editing.valueSecondary) : '');
      setPulse(editing.pulse !== null ? String(editing.pulse) : '');
      setUnit(editing.unit);
      setMeasuredAt(toLocalDateTimeInput(editing.measuredAt));
      setContext(editing.context ?? '');
      setNotes(editing.notes ?? '');
    } else {
      const target =
        types.find((t) => t.key === initialVitalKey) ??
        types.find((t) => t.key === 'blood_pressure') ??
        types[0];
      setSelectedTypeId(target?.id ?? '');
      setUnit(target?.preferredUnit ?? target?.unit ?? '');
      setValuePrimary('');
      setValueSecondary('');
      setPulse('');
      setMeasuredAt(toLocalDateTimeInput());
      setContext('');
      setNotes('');
    }
  }, [open, editing, initialVitalKey, types]);

  if (!open) return null;

  const activeType = types.find((t) => t.id === selectedTypeId) ?? null;
  const isBp = activeType?.key === 'blood_pressure';

  async function submit(confirmOutOfRange: boolean) {
    if (!activeType) return;
    setError(null);
    if (!confirmOutOfRange) setRangeWarnings(null);

    const primaryNum = Number(valuePrimary);
    if (!valuePrimary.trim() || !Number.isFinite(primaryNum) || primaryNum <= 0) {
      setError(`Enter a valid positive number for ${isBp ? 'systolic pressure' : activeType.name}.`);
      return;
    }

    let secondaryNum: number | null = null;
    if (isBp) {
      secondaryNum = Number(valueSecondary);
      if (!valueSecondary.trim() || !Number.isFinite(secondaryNum) || secondaryNum <= 0) {
        setError('Enter a valid diastolic pressure.');
        return;
      }
    }

    let pulseNum: number | null = null;
    if (isBp && pulse.trim()) {
      pulseNum = Number(pulse);
      if (!Number.isInteger(pulseNum) || pulseNum <= 0) {
        setError('Pulse must be a whole number.');
        return;
      }
    }

    const payload = {
      ...(editing ? {} : { vitalTypeId: activeType.id }),
      valuePrimary: primaryNum,
      ...(isBp ? { valueSecondary: secondaryNum, pulse: pulseNum } : {}),
      unit: unit || activeType.preferredUnit || activeType.unit,
      measuredAt: measuredAt ? new Date(measuredAt).toISOString() : new Date().toISOString(),
      context: context || null,
      notes: notes.trim() || null,
      confirmOutOfRange,
    };

    setBusy(true);
    try {
      const data = await apiRequest<{
        reading: VitalReadingDto;
        bpCrisisWarning: CrisisBannerInfo | null;
      }>(editing ? `/api/v1/vitals/${editing.id}` : '/api/v1/vitals', {
        method: editing ? 'PATCH' : 'POST',
        body: payload,
      });
      onSaved(data.reading, data.bpCrisisWarning);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'OUT_OF_RANGE_CONFIRM_REQUIRED') {
        const details = err.details as { warnings?: string[] } | undefined;
        setRangeWarnings(details?.warnings ?? [err.message]);
      } else {
        setError(err instanceof ApiError ? err.message : 'Could not save reading.');
      }
    } finally {
      setBusy(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void submit(false);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vital-modal-title"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-6 shadow-xl sm:rounded-2xl">
        <div className="flex items-center justify-between gap-2">
          <h3 id="vital-modal-title" className="text-xl font-bold text-slate-900">
            {editing ? `Edit ${activeType?.name ?? 'reading'}` : isBp ? 'Add BP reading' : `Add ${activeType?.name ?? 'vital'}`}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="flex min-h-10 min-w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="mt-4 space-y-4">
          {!editing && (
            <div>
              <label htmlFor="vital-type-select" className="block text-sm font-medium text-slate-800">
                Vital type
              </label>
              <select
                id="vital-type-select"
                value={selectedTypeId}
                onChange={(e) => {
                  const next = types.find((t) => t.id === e.target.value);
                  setSelectedTypeId(e.target.value);
                  setUnit(next?.preferredUnit ?? next?.unit ?? '');
                  setRangeWarnings(null);
                  setError(null);
                }}
                className="mt-1 min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-slate-900"
              >
                {types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {isBp ? (
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="bp-sys" className="block text-sm font-medium text-slate-800">
                  Systolic
                </label>
                <input
                  id="bp-sys"
                  type="number"
                  inputMode="numeric"
                  required
                  placeholder="120"
                  value={valuePrimary}
                  onChange={(e) => {
                    setValuePrimary(e.target.value);
                    setRangeWarnings(null);
                  }}
                  className="mt-1 min-h-12 w-full rounded-lg border border-slate-300 px-3 text-lg font-semibold"
                />
                <span className="text-xs text-slate-500">Top number</span>
              </div>
              <div>
                <label htmlFor="bp-dia" className="block text-sm font-medium text-slate-800">
                  Diastolic
                </label>
                <input
                  id="bp-dia"
                  type="number"
                  inputMode="numeric"
                  required
                  placeholder="80"
                  value={valueSecondary}
                  onChange={(e) => {
                    setValueSecondary(e.target.value);
                    setRangeWarnings(null);
                  }}
                  className="mt-1 min-h-12 w-full rounded-lg border border-slate-300 px-3 text-lg font-semibold"
                />
                <span className="text-xs text-slate-500">Bottom number</span>
              </div>
              <div>
                <label htmlFor="bp-pulse" className="block text-sm font-medium text-slate-800">
                  Pulse
                </label>
                <input
                  id="bp-pulse"
                  type="number"
                  inputMode="numeric"
                  placeholder="72"
                  value={pulse}
                  onChange={(e) => {
                    setPulse(e.target.value);
                    setRangeWarnings(null);
                  }}
                  className="mt-1 min-h-12 w-full rounded-lg border border-slate-300 px-3 text-lg font-semibold"
                />
                <span className="text-xs text-slate-500">bpm (opt.)</span>
              </div>
            </div>
          ) : (
            <div className="flex gap-3">
              <div className="flex-1">
                <label htmlFor="vital-value" className="block text-sm font-medium text-slate-800">
                  Value
                </label>
                <input
                  id="vital-value"
                  type="number"
                  step="any"
                  inputMode="decimal"
                  required
                  value={valuePrimary}
                  onChange={(e) => {
                    setValuePrimary(e.target.value);
                    setRangeWarnings(null);
                  }}
                  className="mt-1 min-h-12 w-full rounded-lg border border-slate-300 px-3 text-lg font-semibold"
                />
              </div>
              <div className="w-32">
                <label htmlFor="vital-unit" className="block text-sm font-medium text-slate-800">
                  Unit
                </label>
                {activeType && activeType.allowedUnits.length > 1 ? (
                  <select
                    id="vital-unit"
                    value={unit}
                    onChange={(e) => {
                      setUnit(e.target.value);
                      setRangeWarnings(null);
                    }}
                    className="mt-1 min-h-12 w-full rounded-lg border border-slate-300 bg-white px-2"
                  >
                    {activeType.allowedUnits.map((u) => (
                      <option key={u} value={u}>
                        {displayUnitLabel(u)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="mt-1 flex min-h-12 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-slate-700">
                    {displayUnitLabel(activeType?.unit ?? unit)}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="vital-time" className="block text-sm font-medium text-slate-800">
                Measured at
              </label>
              <input
                id="vital-time"
                type="datetime-local"
                required
                value={measuredAt}
                onChange={(e) => setMeasuredAt(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="vital-context" className="block text-sm font-medium text-slate-800">
                When / Context
              </label>
              <select
                id="vital-context"
                value={context}
                onChange={(e) => setContext(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">Not specified</option>
                {VITAL_CONTEXTS.map((c) => (
                  <option key={c} value={c}>
                    {CONTEXT_LABELS[c]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="vital-notes" className="block text-sm font-medium text-slate-800">
              Notes (optional)
            </label>
            <textarea
              id="vital-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Seated after 5 minutes of rest"
              className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm"
            />
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-900">
              {error}
            </div>
          )}

          {rangeWarnings && (
            <div
              role="alert"
              className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
            >
              <div className="flex items-start gap-2 font-semibold">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
                <span>Please double-check this reading</span>
              </div>
              <ul className="list-disc space-y-1 pl-5">
                {rangeWarnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
              <button
                type="button"
                disabled={busy}
                onClick={() => void submit(true)}
                className="min-h-11 w-full rounded-lg bg-amber-700 px-4 font-semibold text-white hover:bg-amber-800 disabled:opacity-60"
              >
                {busy ? 'Saving...' : 'Yes, save this value anyway'}
              </button>
            </div>
          )}

          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-12 flex-1 rounded-lg border border-slate-300 bg-white font-medium text-slate-800 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="min-h-12 flex-1 rounded-lg bg-teal-700 font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {busy ? 'Saving...' : editing ? 'Save changes' : 'Save reading'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
