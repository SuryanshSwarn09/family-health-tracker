import { PAUSE_DISCLAIMER, type MedicineDto } from '@fht/shared';
import { AlertCircle, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, apiRequest } from '../lib/api';

function todayLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function PauseMedicineModal({
  open,
  medicine,
  onClose,
  onSaved,
}: {
  open: boolean;
  medicine: MedicineDto | null; // null = pause ALL medicines
  onClose: () => void;
  onSaved: () => void;
}) {
  const [startDate, setStartDate] = useState(todayLocal());
  const [endDate, setEndDate] = useState(todayLocal());
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setStartDate(todayLocal());
    setEndDate(todayLocal());
    setReason('');
    setError(null);
  }, [open, medicine]);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!reason.trim()) {
      setError('Please enter a reason (for example, hospital stay or travel).');
      return;
    }
    setBusy(true);
    try {
      await apiRequest('/api/v1/pauses', {
        method: 'POST',
        body: {
          medicineId: medicine?.id ?? null,
          startDate,
          endDate,
          reason: reason.trim(),
        },
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save pause period.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-modal-title"
    >
      <div className="w-full max-w-md rounded-t-2xl bg-white p-6 shadow-xl sm:rounded-2xl">
        <div className="flex items-center justify-between gap-2">
          <h3 id="pause-modal-title" className="text-lg font-bold text-slate-900">
            {medicine ? `Pause ${medicine.name} ${medicine.strength}` : 'Pause all medicines'}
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

        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-950">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
          <p className="leading-relaxed">{PAUSE_DISCLAIMER}</p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="pause-start" className="block text-sm font-medium text-slate-800">
                Start date
              </label>
              <input
                id="pause-start"
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="pause-end" className="block text-sm font-medium text-slate-800">
                End date
              </label>
              <input
                id="pause-end"
                type="date"
                required
                value={endDate}
                min={startDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="pause-reason" className="block text-sm font-medium text-slate-800">
              Reason
            </label>
            <input
              id="pause-reason"
              type="text"
              required
              placeholder="e.g. Hospital stay, travel, doctor temporary hold"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>

          {error && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
              {error}
            </p>
          )}

          <div className="flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 flex-1 rounded-lg border border-slate-300 bg-white font-medium text-slate-800 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="min-h-11 flex-1 rounded-lg bg-amber-700 font-semibold text-white hover:bg-amber-800 disabled:opacity-60"
            >
              {busy ? 'Saving...' : 'Save pause'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
