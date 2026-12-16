import {
  displayUnitLabel,
  type VitalReadingDto,
  type VitalTypeDto,
} from '@fht/shared';
import { AlertOctagon, Download, HeartPulse, Pencil, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AddVitalModal, type CrisisBannerInfo } from '../components/AddVitalModal';
import { BPBadge } from '../components/BPBadge';
import { useAuth } from '../contexts/AuthContext';
import { ApiError, apiRequest } from '../lib/api';

interface VitalsListResponse {
  items: VitalReadingDto[];
  total: number;
  page: number;
  totalPages: number;
}

const CONTEXT_LABELS: Record<string, string> = {
  morning: 'Morning',
  evening: 'Evening',
  before_medicine: 'Before medicine',
  after_medicine: 'After medicine',
  resting: 'Resting',
  after_activity: 'After activity',
  other: 'Other',
};

function formatReadingValue(r: VitalReadingDto): string {
  if (r.vitalKey === 'blood_pressure' && r.valueSecondary !== null) {
    return `${r.valuePrimary}/${r.valueSecondary} mmHg${r.pulse ? ` · ${r.pulse} bpm` : ''}`;
  }
  const primary = `${r.displayValuePrimary} ${r.displayUnit}`;
  if (displayUnitLabel(r.unit) !== r.displayUnit) {
    return `${primary} (${r.valuePrimary} ${displayUnitLabel(r.unit)})`;
  }
  return primary;
}

export function VitalsPage() {
  const { user } = useAuth();
  const [types, setTypes] = useState<VitalTypeDto[]>([]);
  const [list, setList] = useState<VitalsListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [crisisBanner, setCrisisBanner] = useState<CrisisBannerInfo | null>(null);

  // Filters
  const [typeFilter, setTypeFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortBy, setSortBy] = useState<'measuredAt' | 'valuePrimary'>('measuredAt');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [page, setPage] = useState(1);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalVitalKey, setModalVitalKey] = useState('blood_pressure');
  const [editing, setEditing] = useState<VitalReadingDto | null>(null);

  // Custom vital type state (Patient only)
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customUnit, setCustomUnit] = useState('');
  const [customMin, setCustomMin] = useState('');
  const [customMax, setCustomMax] = useState('');
  const [customNormMin, setCustomNormMin] = useState('');
  const [customNormMax, setCustomNormMax] = useState('');
  const [customMsg, setCustomMsg] = useState<string | null>(null);

  const canWrite = user?.role === 'patient' || user?.role === 'caregiver';

  const loadTypes = useCallback(async () => {
    const res = await apiRequest<{ types: VitalTypeDto[] }>('/api/v1/vitals/types');
    setTypes(res.types);
  }, []);

  const loadReadings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: '20',
        sortBy,
        sortDir,
      });
      if (typeFilter) params.set('vitalTypeId', typeFilter);
      if (fromDate) params.set('from', new Date(`${fromDate}T00:00:00`).toISOString());
      if (toDate) params.set('to', new Date(`${toDate}T23:59:59.999`).toISOString());

      const res = await apiRequest<VitalsListResponse>(`/api/v1/vitals?${params.toString()}`);
      setList(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load vitals.');
    } finally {
      setLoading(false);
    }
  }, [page, sortBy, sortDir, typeFilter, fromDate, toDate]);

  useEffect(() => {
    void loadTypes();
  }, [loadTypes]);

  useEffect(() => {
    void loadReadings();
  }, [loadReadings]);

  async function handleExportCsv() {
    try {
      const params = new URLSearchParams();
      if (typeFilter) params.set('vitalTypeId', typeFilter);
      if (fromDate) params.set('from', new Date(`${fromDate}T00:00:00`).toISOString());
      if (toDate) params.set('to', new Date(`${toDate}T23:59:59.999`).toISOString());
      const res = await fetch(`/api/v1/vitals/export.csv?${params.toString()}`, { credentials: 'include' });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'vitals-history.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError('Could not export CSV right now.');
    }
  }

  async function handleDelete(reading: VitalReadingDto) {
    if (!window.confirm(`Delete this ${reading.vitalName} reading from ${new Date(reading.measuredAt).toLocaleString()}?`)) {
      return;
    }
    setError(null);
    try {
      await apiRequest(`/api/v1/vitals/${reading.id}`, { method: 'DELETE' });
      await loadReadings();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete reading.');
    }
  }

  async function handleAddCustomType(e: FormEvent) {
    e.preventDefault();
    setCustomMsg(null);
    setError(null);
    try {
      await apiRequest('/api/v1/vitals/types', {
        method: 'POST',
        body: {
          name: customName,
          unit: customUnit,
          minPlausible: Number(customMin),
          maxPlausible: Number(customMax),
          normalMin: customNormMin.trim() ? Number(customNormMin) : null,
          normalMax: customNormMax.trim() ? Number(customNormMax) : null,
        },
      });
      setCustomName('');
      setCustomUnit('');
      setCustomMin('');
      setCustomMax('');
      setCustomNormMin('');
      setCustomNormMax('');
      setCustomMsg('Custom vital type added.');
      await loadTypes();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not add custom vital type.');
    }
  }

  function canEditRow(r: VitalReadingDto): boolean {
    if (!user) return false;
    return user.role === 'patient' || (user.role === 'caregiver' && r.recordedBy === user.id);
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Vitals</h2>
          <p className="mt-1 text-slate-600">Record blood pressure and other vital signs over time.</p>
        </div>

        <div className="flex flex-wrap gap-2">
          {canWrite && (
            <>
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setModalVitalKey('blood_pressure');
                  setModalOpen(true);
                }}
                className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-teal-700 px-5 font-semibold text-white shadow-sm hover:bg-teal-800"
              >
                <HeartPulse className="h-5 w-5" aria-hidden="true" />
                <span>Add BP reading</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setModalVitalKey('blood_sugar');
                  setModalOpen(true);
                }}
                className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 font-semibold text-slate-800 hover:bg-slate-50"
              >
                <Plus className="h-5 w-5" aria-hidden="true" />
                <span>Add other vital</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 font-medium text-slate-800 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>CSV</span>
          </button>
        </div>
      </header>

      {crisisBanner && (
        <div
          role="alert"
          className="rounded-xl border-2 border-red-800 bg-red-700 p-5 text-white shadow-md"
        >
          <div className="flex items-start gap-3">
            <AlertOctagon className="mt-0.5 h-6 w-6 shrink-0" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-lg font-bold">Hypertensive Crisis Warning</p>
              <p className="font-medium">{crisisBanner.message}</p>
              <p className="text-sm text-red-50">{crisisBanner.emergencyNote}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCrisisBanner(null)}
            className="mt-3 min-h-10 rounded-lg bg-white/20 px-4 text-sm font-semibold hover:bg-white/30"
          >
            I understand
          </button>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          {error}
        </div>
      )}

      {/* Filters */}
      <section className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div>
          <label htmlFor="flt-type" className="block text-xs font-medium text-slate-600">Type</label>
          <select
            id="flt-type"
            value={typeFilter}
            onChange={(e) => {
              setPage(1);
              setTypeFilter(e.target.value);
            }}
            className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
          >
            <option value="">All vitals</option>
            {types.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="flt-from" className="block text-xs font-medium text-slate-600">From</label>
          <input
            id="flt-from"
            type="date"
            value={fromDate}
            onChange={(e) => {
              setPage(1);
              setFromDate(e.target.value);
            }}
            className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2.5 text-sm"
          />
        </div>
        <div>
          <label htmlFor="flt-to" className="block text-xs font-medium text-slate-600">To</label>
          <input
            id="flt-to"
            type="date"
            value={toDate}
            onChange={(e) => {
              setPage(1);
              setToDate(e.target.value);
            }}
            className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2.5 text-sm"
          />
        </div>
        <div>
          <label htmlFor="flt-sort" className="block text-xs font-medium text-slate-600">Sort by</label>
          <select
            id="flt-sort"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'measuredAt' | 'valuePrimary')}
            className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
          >
            <option value="measuredAt">Measured time</option>
            <option value="valuePrimary">Value</option>
          </select>
        </div>
        <div>
          <label htmlFor="flt-dir" className="block text-xs font-medium text-slate-600">Order</label>
          <select
            id="flt-dir"
            value={sortDir}
            onChange={(e) => setSortDir(e.target.value as 'desc' | 'asc')}
            className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
          >
            <option value="desc">Newest / Highest</option>
            <option value="asc">Oldest / Lowest</option>
          </select>
        </div>
      </section>

      {/* Mobile card list */}
      <section className="space-y-3 md:hidden">
        {loading ? (
          <p className="rounded-xl border border-slate-200 bg-white p-5 text-center text-sm text-slate-500">Loading...</p>
        ) : list?.items.length === 0 ? (
          <p className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">No readings match your filters.</p>
        ) : (
          list?.items.map((r) => (
            <article key={r.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-medium text-slate-600">{r.vitalName}</p>
                  <p className="text-lg font-bold text-slate-900">{formatReadingValue(r)}</p>
                </div>
                {r.bpClassification && <BPBadge classification={r.bpClassification} />}
              </div>
              <p className="text-xs text-slate-600">
                {new Date(r.measuredAt).toLocaleString()}
                {r.context ? ` · ${CONTEXT_LABELS[r.context] ?? r.context}` : ''}
                {` · by ${r.recordedByName}`}
              </p>
              {r.notes && <p className="text-sm text-slate-700">{r.notes}</p>}
              {canEditRow(r) && (
                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(r);
                      setModalOpen(true);
                    }}
                    className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700"
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(r)}
                    className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-red-200 px-3 text-sm font-medium text-red-700"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                </div>
              )}
            </article>
          ))
        )}
      </section>

      {/* Desktop table */}
      <section className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-slate-700">
            <tr>
              <th className="px-4 py-3 font-semibold">Measured</th>
              <th className="px-4 py-3 font-semibold">Type</th>
              <th className="px-4 py-3 font-semibold">Reading</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold">Context</th>
              <th className="px-4 py-3 font-semibold">Recorded by</th>
              <th className="px-4 py-3 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={7} className="px-4 py-6 text-center text-slate-500">Loading...</td></tr>
            ) : list?.items.length === 0 ? (
              <tr><td colSpan={7} className="px-4 py-6 text-center text-slate-500">No readings match your filters.</td></tr>
            ) : (
              list?.items.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                    {new Date(r.measuredAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">{r.vitalName}</td>
                  <td className="whitespace-nowrap px-4 py-3 font-semibold text-slate-900">
                    {formatReadingValue(r)}
                    {r.notes && <p className="mt-0.5 max-w-xs truncate text-xs font-normal text-slate-500">{r.notes}</p>}
                  </td>
                  <td className="px-4 py-3">
                    {r.bpClassification ? (
                      <BPBadge classification={r.bpClassification} />
                    ) : r.outOfRangeConfirm ? (
                      <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-xs font-medium text-amber-900">
                        Confirmed
                      </span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {r.context ? CONTEXT_LABELS[r.context] ?? r.context : '—'}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{r.recordedByName}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    {canEditRow(r) ? (
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(r);
                            setModalOpen(true);
                          }}
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(r)}
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-red-200 px-2.5 text-xs font-medium text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">Read-only</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      {list && list.totalPages > 1 && (
        <div className="flex items-center justify-between">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium disabled:opacity-50"
          >
            Previous
          </button>
          <span className="text-sm text-slate-600">
            Page {list.page} of {list.totalPages} ({list.total} readings)
          </span>
          <button
            type="button"
            disabled={page >= list.totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium disabled:opacity-50"
          >
            Next
          </button>
        </div>
      )}

      {user?.role === 'patient' && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Custom Vital Types</h3>
              <p className="text-sm text-slate-600">Add extra metrics to track (for example, Peak Flow or Steps).</p>
            </div>
            <button
              type="button"
              onClick={() => setShowCustomForm((v) => !v)}
              className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              {showCustomForm ? 'Hide' : 'Add custom type'}
            </button>
          </div>
          {customMsg && <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{customMsg}</p>}
          {showCustomForm && (
            <form onSubmit={(e) => void handleAddCustomType(e)} className="mt-4 grid gap-3 sm:grid-cols-3">
              <input required placeholder="Name (e.g. Peak Flow)" value={customName} onChange={(e) => setCustomName(e.target.value)} className="min-h-11 rounded-lg border border-slate-300 px-3" />
              <input required placeholder="Unit (e.g. L/min)" value={customUnit} onChange={(e) => setCustomUnit(e.target.value)} className="min-h-11 rounded-lg border border-slate-300 px-3" />
              <input required type="number" step="any" placeholder="Min plausible" value={customMin} onChange={(e) => setCustomMin(e.target.value)} className="min-h-11 rounded-lg border border-slate-300 px-3" />
              <input required type="number" step="any" placeholder="Max plausible" value={customMax} onChange={(e) => setCustomMax(e.target.value)} className="min-h-11 rounded-lg border border-slate-300 px-3" />
              <input type="number" step="any" placeholder="Normal min (optional)" value={customNormMin} onChange={(e) => setCustomNormMin(e.target.value)} className="min-h-11 rounded-lg border border-slate-300 px-3" />
              <input type="number" step="any" placeholder="Normal max (optional)" value={customNormMax} onChange={(e) => setCustomNormMax(e.target.value)} className="min-h-11 rounded-lg border border-slate-300 px-3" />
              <div className="sm:col-span-3">
                <button type="submit" className="min-h-11 rounded-lg bg-teal-700 px-5 font-semibold text-white hover:bg-teal-800">
                  Save custom vital type
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      <AddVitalModal
        open={modalOpen}
        types={types}
        initialVitalKey={modalVitalKey}
        editing={editing}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
        }}
        onSaved={(_saved, crisis) => {
          if (crisis) setCrisisBanner(crisis);
          void loadReadings();
        }}
      />
    </div>
  );
}
