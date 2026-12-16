import {
  PAUSE_DISCLAIMER,
  type MedicineDto,
  type PausePeriodDto,
} from '@fht/shared';
import { CalendarOff, PauseCircle, Pencil, Pill, Plus, StopCircle, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PauseMedicineModal } from '../components/PauseMedicineModal';
import { useAuth } from '../contexts/AuthContext';
import { ApiError, apiRequest } from '../lib/api';

const TIMING_LABELS: Record<string, string> = {
  before_food: 'Before food',
  with_food: 'With food',
  after_food: 'After food',
  any_time: 'Any time',
};

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const STATUS_BADGE: Record<string, string> = {
  active: 'bg-emerald-50 text-emerald-900 border-emerald-200',
  paused: 'bg-amber-50 text-amber-900 border-amber-200',
  stopped: 'bg-slate-100 text-slate-700 border-slate-300',
};

function formatDays(days: number[]): string {
  if (days.length === 7) return 'Every day';
  return days.map((d) => DAY_NAMES[d] ?? d).join(', ');
}

export function MedicinesPage() {
  const { user } = useAuth();
  const [medicines, setMedicines] = useState<MedicineDto[]>([]);
  const [pauses, setPauses] = useState<PausePeriodDto[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [pauseModalOpen, setPauseModalOpen] = useState(false);
  const [pauseTarget, setPauseTarget] = useState<MedicineDto | null>(null);

  const canWrite = user?.role === 'patient' || user?.role === 'caregiver';

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());
      const [medRes, pauseRes] = await Promise.all([
        apiRequest<{ medicines: MedicineDto[] }>(`/api/v1/medicines?${params.toString()}`),
        apiRequest<{ pauses: PausePeriodDto[] }>('/api/v1/pauses'),
      ]);
      setMedicines(medRes.medicines);
      setPauses(pauseRes.pauses);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load medicines.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleStop(m: MedicineDto) {
    if (!window.confirm(`Stop tracking ${m.name} ${m.strength}? History will be preserved. ${PAUSE_DISCLAIMER}`)) {
      return;
    }
    try {
      await apiRequest(`/api/v1/medicines/${m.id}/stop`, { method: 'POST', body: {} });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not stop medicine.');
    }
  }

  async function handleDelete(m: MedicineDto) {
    if (!window.confirm(`Remove ${m.name} ${m.strength} from your current medicines list?`)) {
      return;
    }
    try {
      await apiRequest(`/api/v1/medicines/${m.id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not remove medicine.');
    }
  }

  async function handleCancelPause(id: string) {
    try {
      await apiRequest(`/api/v1/pauses/${id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not cancel pause period.');
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Medicines</h2>
          <p className="mt-1 text-slate-600">Current prescriptions, schedules, and pause periods.</p>
        </div>
        {canWrite && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setPauseTarget(null);
                setPauseModalOpen(true);
              }}
              className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 font-semibold text-amber-950 hover:bg-amber-100"
            >
              <PauseCircle className="h-5 w-5" aria-hidden="true" />
              <span>Pause all</span>
            </button>
            <Link
              to="/medicines/new"
              className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-teal-700 px-5 font-semibold text-white hover:bg-teal-800"
            >
              <Plus className="h-5 w-5" aria-hidden="true" />
              <span>Add medicine</span>
            </Link>
          </div>
        )}
      </header>

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          {error}
        </div>
      )}

      {/* Search & Filter */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row">
        <input
          type="search"
          placeholder="Search by name, generic name, or strength..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="min-h-11 flex-1 rounded-lg border border-slate-300 px-3 text-sm"
        />
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm sm:w-44"
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="paused">Paused</option>
          <option value="stopped">Stopped</option>
        </select>
      </div>

      {/* Medicine List */}
      {loading ? (
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">Loading medicines...</p>
      ) : medicines.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
          <Pill className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
          <p className="mt-2 font-medium text-slate-700">No medicines found.</p>
          {canWrite && (
            <Link to="/medicines/new" className="mt-3 inline-flex font-semibold text-teal-700 hover:underline">
              Add your first medicine →
            </Link>
          )}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {medicines.map((m) => (
            <article key={m.id} className="flex flex-col rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex gap-4">
                {m.photoUrl ? (
                  <img
                    src={m.photoUrl}
                    alt={`${m.name} ${m.strength}`}
                    className="h-16 w-16 shrink-0 rounded-lg border border-slate-200 object-cover"
                  />
                ) : (
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
                    <Pill className="h-7 w-7" aria-hidden="true" />
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-lg font-bold text-slate-900">
                        {m.name} <span className="font-semibold text-slate-600">{m.strength}</span>
                      </h3>
                      {m.genericName && <p className="text-xs text-slate-500">{m.genericName}</p>}
                    </div>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${STATUS_BADGE[m.status]}`}
                    >
                      {m.status}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-700 capitalize">
                    {m.doseAmount} {m.doseUnit} ({m.form}) · {TIMING_LABELS[m.timing]}
                  </p>
                </div>
              </div>

              <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-sm text-slate-700">
                <p>
                  <span className="font-medium text-slate-900">Schedule:</span>{' '}
                  {m.schedules.map((s) => s.timeOfDay).join(', ') || 'None'}{' '}
                  {m.schedules[0] ? `(${formatDays(m.schedules[0].daysOfWeek)})` : ''}
                </p>
                {m.stock && (
                  <p>
                    <span className="font-medium text-slate-900">Stock:</span> {m.stock.quantity} {m.stock.unit}
                    {m.stock.expiryDate ? ` · Expires ${m.stock.expiryDate}` : ''}
                  </p>
                )}
                {m.prescriber && (
                  <p>
                    <span className="font-medium text-slate-900">Doctor:</span> {m.prescriber}
                  </p>
                )}
                <p className="text-xs text-slate-500">
                  Started {m.startDate}
                  {m.endDate ? ` · Ends ${m.endDate}` : ''}
                </p>
                {m.notes && <p className="text-xs text-slate-600">{m.notes}</p>}
              </div>

              {canWrite && (
                <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                  <Link
                    to={`/medicines/${m.id}/edit`}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                    <span>Edit</span>
                  </Link>
                  {m.status === 'active' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setPauseTarget(m);
                          setPauseModalOpen(true);
                        }}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-amber-300 px-3 text-sm font-medium text-amber-900 hover:bg-amber-50"
                      >
                        <PauseCircle className="h-4 w-4" aria-hidden="true" />
                        <span>Pause</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleStop(m)}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <StopCircle className="h-4 w-4" aria-hidden="true" />
                        <span>Stop</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDelete(m)}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-red-200 px-3 text-sm font-medium text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {/* Pause Periods */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <CalendarOff className="h-5 w-5 text-amber-700" aria-hidden="true" />
          <h3 className="text-base font-semibold text-slate-900">Pause Periods</h3>
        </div>
        <p className="mt-1 text-xs text-slate-600">{PAUSE_DISCLAIMER}</p>
        {pauses.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No pause periods scheduled.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-200">
            {pauses.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <div>
                  <p className="font-semibold text-slate-900">
                    {p.medicineName ?? 'All medicines'} · {p.startDate} to {p.endDate}
                  </p>
                  <p className="text-slate-600">
                    {p.reason} · added by {p.createdByName}
                  </p>
                </div>
                {canWrite && (
                  <button
                    type="button"
                    onClick={() => void handleCancelPause(p.id)}
                    className="min-h-9 rounded-lg border border-slate-300 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Cancel pause
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <PauseMedicineModal
        open={pauseModalOpen}
        medicine={pauseTarget}
        onClose={() => setPauseModalOpen(false)}
        onSaved={() => void load()}
      />
    </div>
  );
}
