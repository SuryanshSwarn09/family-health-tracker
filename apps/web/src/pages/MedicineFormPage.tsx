import {
  MEDICINE_FORMS,
  MEDICINE_TIMINGS,
  type MedicineDto,
  type MedicineForm,
  type MedicineTiming,
} from '@fht/shared';
import { AlertTriangle, Plus, Trash2, Upload } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { ApiError, apiRequest, ensureCsrfToken } from '../lib/api';

const DAY_CHIPS = [
  { day: 0, label: 'Sun' },
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
];

const TIMING_LABELS: Record<MedicineTiming, string> = {
  before_food: 'Before food',
  with_food: 'With food',
  after_food: 'After food',
  any_time: 'Any time',
};

function todayLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function MedicineFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const { user } = useAuth();

  const [name, setName] = useState('');
  const [genericName, setGenericName] = useState('');
  const [strength, setStrength] = useState('');
  const [form, setForm] = useState<MedicineForm>('tablet');
  const [doseAmount, setDoseAmount] = useState('1');
  const [doseUnit, setDoseUnit] = useState('tablet');
  const [timing, setTiming] = useState<MedicineTiming>('after_food');
  const [timesOfDay, setTimesOfDay] = useState<string[]>(['08:00']);
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [startingStock, setStartingStock] = useState('30');
  const [reorderThresholdDays, setReorderThresholdDays] = useState('7');
  const [expiryDate, setExpiryDate] = useState('');
  const [pharmacy, setPharmacy] = useState('');
  const [prescriber, setPrescriber] = useState('');
  const [startDate, setStartDate] = useState(todayLocal());
  const [endDate, setEndDate] = useState('');
  const [notes, setNotes] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [existingPhotoUrl, setExistingPhotoUrl] = useState<string | null>(null);

  const [loading, setLoading] = useState(isEdit);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    apiRequest<{ medicine: MedicineDto }>(`/api/v1/medicines/${id}`)
      .then(({ medicine: m }) => {
        setName(m.name);
        setGenericName(m.genericName ?? '');
        setStrength(m.strength);
        setForm(m.form);
        setDoseAmount(String(m.doseAmount));
        setDoseUnit(m.doseUnit);
        setTiming(m.timing);
        setTimesOfDay(m.schedules.length > 0 ? m.schedules.map((s) => s.timeOfDay) : ['08:00']);
        setDaysOfWeek(m.schedules[0]?.daysOfWeek ?? [0, 1, 2, 3, 4, 5, 6]);
        setReorderThresholdDays(String(m.stock?.reorderThresholdDays ?? 7));
        setExpiryDate(m.stock?.expiryDate ?? '');
        setPharmacy(m.pharmacy ?? m.stock?.pharmacy ?? '');
        setPrescriber(m.prescriber ?? '');
        setStartDate(m.startDate);
        setEndDate(m.endDate ?? '');
        setNotes(m.notes ?? '');
        setExistingPhotoUrl(m.photoUrl);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Could not load medicine.'))
      .finally(() => setLoading(false));
  }, [id]);

  if (user?.role === 'viewer') {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-amber-950">
        Viewers have read-only access and cannot add or edit medicines.
      </div>
    );
  }

  function toggleDay(day: number) {
    setDaysOfWeek((prev) =>
      prev.includes(day) ? (prev.length > 1 ? prev.filter((d) => d !== day) : prev) : [...prev, day].sort((a, b) => a - b),
    );
  }

  async function uploadSelectedPhoto(medicineId: string, file: File) {
    const csrf = await ensureCsrfToken();
    const formData = new FormData();
    formData.append('photo', file);
    const res = await fetch(`/api/v1/medicines/${medicineId}/photo`, {
      method: 'POST',
      headers: { 'X-CSRF-Token': csrf },
      credentials: 'include',
      body: formData,
    });
    if (!res.ok) {
      const json = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      throw new Error(json?.error?.message ?? 'Photo upload failed.');
    }
  }

  async function submitForm(confirmDuplicate: boolean) {
    setError(null);
    if (!confirmDuplicate) setDuplicateWarning(null);

    const doseNum = Number(doseAmount);
    if (!Number.isFinite(doseNum) || doseNum <= 0) {
      setError('Dose per intake must be greater than zero.');
      return;
    }

    setBusy(true);
    try {
      const common = {
        name: name.trim(),
        genericName: genericName.trim() || null,
        strength: strength.trim(),
        form,
        doseAmount: doseNum,
        doseUnit: doseUnit.trim(),
        timing,
        timesOfDay,
        daysOfWeek,
        reorderThresholdDays: Number(reorderThresholdDays),
        expiryDate: expiryDate || null,
        pharmacy: pharmacy.trim() || null,
        prescriber: prescriber.trim() || null,
        startDate,
        endDate: endDate || null,
        notes: notes.trim() || null,
      };

      const res = await apiRequest<{ medicine: MedicineDto }>(
        isEdit ? `/api/v1/medicines/${id}` : '/api/v1/medicines',
        {
          method: isEdit ? 'PATCH' : 'POST',
          body: isEdit
            ? common
            : {
                ...common,
                startingStock: Number(startingStock),
                confirmDuplicate,
              },
        },
      );

      if (photoFile) {
        await uploadSelectedPhoto(res.medicine.id, photoFile);
      }

      navigate('/medicines');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'DUPLICATE_MEDICINE_CONFIRM_REQUIRED') {
        setDuplicateWarning(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Could not save medicine.');
      }
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void submitForm(false);
  }

  if (loading) {
    return <p className="text-slate-600">Loading medicine...</p>;
  }

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{isEdit ? 'Edit medicine' : 'Add medicine'}</h2>
          <p className="mt-1 text-slate-600">
            Creates the medicine, schedule entries, and starting stock item together.
          </p>
        </div>
        <Link to="/medicines" className="text-sm font-semibold text-teal-700 hover:underline">
          ← Back to list
        </Link>
      </header>

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          {error}
        </div>
      )}

      {duplicateWarning && (
        <div role="alert" className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <div className="flex items-start gap-2 font-semibold">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
            <span>{duplicateWarning}</span>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void submitForm(true)}
            className="min-h-11 rounded-lg bg-amber-700 px-4 font-semibold text-white hover:bg-amber-800"
          >
            Add anyway as a separate entry
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="med-name" className="block text-sm font-medium text-slate-800">Medicine name *</label>
            <input id="med-name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Amlodipine" className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" />
          </div>
          <div>
            <label htmlFor="med-generic" className="block text-sm font-medium text-slate-800">Generic name</label>
            <input id="med-generic" value={genericName} onChange={(e) => setGenericName(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" />
          </div>
          <div>
            <label htmlFor="med-strength" className="block text-sm font-medium text-slate-800">Strength *</label>
            <input id="med-strength" required value={strength} onChange={(e) => setStrength(e.target.value)} placeholder="e.g. 5 mg" className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" />
          </div>
          <div>
            <label htmlFor="med-form" className="block text-sm font-medium text-slate-800">Form *</label>
            <select id="med-form" value={form} onChange={(e) => setForm(e.target.value as MedicineForm)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 capitalize">
              {MEDICINE_FORMS.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="med-dose" className="block text-sm font-medium text-slate-800">Dose per intake (decimals allowed) *</label>
            <input id="med-dose" type="number" step="any" min="0.01" required value={doseAmount} onChange={(e) => setDoseAmount(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" />
          </div>
          <div>
            <label htmlFor="med-unit" className="block text-sm font-medium text-slate-800">Dose unit *</label>
            <input id="med-unit" required value={doseUnit} onChange={(e) => setDoseUnit(e.target.value)} placeholder="tablet / capsule / ml" className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" />
          </div>
        </div>

        <div className="border-t border-slate-200 pt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-900">Daily Schedule</h3>
            <button
              type="button"
              onClick={() => setTimesOfDay((prev) => [...prev, '20:00'])}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add time</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-3">
            {timesOfDay.map((t, idx) => (
              <div key={`${idx}-${t}`} className="flex items-center gap-1.5">
                <input
                  type="time"
                  required
                  value={t}
                  onChange={(e) => {
                    const copy = [...timesOfDay];
                    copy[idx] = e.target.value;
                    setTimesOfDay(copy);
                  }}
                  className="min-h-11 rounded-lg border border-slate-300 px-3"
                />
                {timesOfDay.length > 1 && (
                  <button
                    type="button"
                    aria-label="Remove schedule time"
                    onClick={() => setTimesOfDay((prev) => prev.filter((_, i) => i !== idx))}
                    className="flex min-h-11 min-w-10 items-center justify-center rounded-lg border border-red-200 text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div>
            <span className="block text-sm font-medium text-slate-800">Days of week</span>
            <div className="mt-2 flex flex-wrap gap-2">
              {DAY_CHIPS.map(({ day, label }) => (
                <button
                  key={day}
                  type="button"
                  onClick={() => toggleDay(day)}
                  className={`min-h-10 rounded-lg border px-3 text-sm font-medium ${
                    daysOfWeek.includes(day)
                      ? 'border-teal-700 bg-teal-50 text-teal-900'
                      : 'border-slate-300 bg-white text-slate-600'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="med-timing" className="block text-sm font-medium text-slate-800">Timing relative to food</label>
            <select id="med-timing" value={timing} onChange={(e) => setTiming(e.target.value as MedicineTiming)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 sm:w-64">
              {MEDICINE_TIMINGS.map((tm) => <option key={tm} value={tm}>{TIMING_LABELS[tm]}</option>)}
            </select>
          </div>
        </div>

        <div className="grid gap-4 border-t border-slate-200 pt-4 sm:grid-cols-3">
          {!isEdit && (
            <div>
              <label htmlFor="med-stock" className="block text-sm font-medium text-slate-800">Starting stock quantity *</label>
              <input id="med-stock" type="number" step="any" min="0" required value={startingStock} onChange={(e) => setStartingStock(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" />
            </div>
          )}
          <div>
            <label htmlFor="med-reorder" className="block text-sm font-medium text-slate-800">Reorder threshold (days)</label>
            <input id="med-reorder" type="number" min="1" max="90" required value={reorderThresholdDays} onChange={(e) => setReorderThresholdDays(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" />
          </div>
          <div>
            <label htmlFor="med-expiry" className="block text-sm font-medium text-slate-800">Expiry date (optional)</label>
            <input id="med-expiry" type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" />
          </div>
          <div>
            <label htmlFor="med-start" className="block text-sm font-medium text-slate-800">Start date *</label>
            <input id="med-start" type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" />
          </div>
          <div>
            <label htmlFor="med-end" className="block text-sm font-medium text-slate-800">End date (optional)</label>
            <input id="med-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" />
          </div>
          <div>
            <label htmlFor="med-doctor" className="block text-sm font-medium text-slate-800">Prescribing doctor</label>
            <input id="med-doctor" value={prescriber} onChange={(e) => setPrescriber(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" />
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="med-pharmacy" className="block text-sm font-medium text-slate-800">Pharmacy / supplier (optional)</label>
            <input id="med-pharmacy" value={pharmacy} onChange={(e) => setPharmacy(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" />
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="med-notes" className="block text-sm font-medium text-slate-800">Purpose / notes</label>
            <textarea id="med-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-3" />
          </div>
        </div>

        <div className="border-t border-slate-200 pt-4">
          <label htmlFor="med-photo" className="flex items-center gap-2 text-sm font-medium text-slate-800">
            <Upload className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <span>Box or tablet photo (optional, JPG/PNG/WebP, max 5 MB, stored encrypted)</span>
          </label>
          <input
            id="med-photo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
            className="mt-2 block text-sm text-slate-700"
          />
          {existingPhotoUrl && !photoFile && (
            <img src={existingPhotoUrl} alt="Current medicine" className="mt-3 h-24 w-24 rounded-lg border border-slate-200 object-cover" />
          )}
        </div>

        <div className="flex gap-3 pt-2">
          <Link to="/medicines" className="inline-flex min-h-12 flex-1 items-center justify-center rounded-lg border border-slate-300 bg-white font-medium text-slate-800 hover:bg-slate-50">
            Cancel
          </Link>
          <button type="submit" disabled={busy} className="min-h-12 flex-1 rounded-lg bg-teal-700 font-semibold text-white hover:bg-teal-800 disabled:opacity-60">
            {busy ? 'Saving...' : isEdit ? 'Save changes' : 'Save medicine'}
          </button>
        </div>
      </form>
    </div>
  );
}
