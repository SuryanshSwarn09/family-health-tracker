import type { VitalSummaryItemDto, VitalTypeDto } from '@fht/shared';
import { Activity, AlertOctagon, HeartPulse, Pill, ShieldCheck, Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AddVitalModal, type CrisisBannerInfo } from '../components/AddVitalModal';
import { BPBadge } from '../components/BPBadge';
import { DisclaimerBanner } from '../components/DisclaimerBanner';
import { useAuth } from '../contexts/AuthContext';
import { apiRequest } from '../lib/api';

export function DashboardPage() {
  const { user } = useAuth();
  const [summary, setSummary] = useState<VitalSummaryItemDto[]>([]);
  const [types, setTypes] = useState<VitalTypeDto[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [crisisBanner, setCrisisBanner] = useState<CrisisBannerInfo | null>(null);

  const loadSummary = useCallback(async () => {
    try {
      const res = await apiRequest<{ items: VitalSummaryItemDto[] }>('/api/v1/vitals/summary');
      setSummary(res.items);
      setTypes(res.items.map((i) => i.vitalType));
    } catch {
      // handled gracefully
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  if (!user) return null;
  const canWrite = user.role === 'patient' || user.role === 'caregiver';

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Hello, {user.name}</h2>
          <p className="mt-1 text-slate-600">
            {user.familyName} · Signed in as{' '}
            <span className="font-medium capitalize text-slate-800">{user.role}</span>
          </p>
        </div>

        {canWrite && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex min-h-14 items-center justify-center gap-2.5 rounded-xl bg-teal-700 px-6 text-base font-semibold text-white shadow-sm hover:bg-teal-800"
          >
            <HeartPulse className="h-6 w-6" aria-hidden="true" />
            <span>Add BP reading</span>
          </button>
        )}
      </header>

      <DisclaimerBanner />

      {crisisBanner && (
        <div role="alert" className="rounded-xl border-2 border-red-800 bg-red-700 p-5 text-white shadow-md">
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

      <section aria-labelledby="latest-vitals-heading">
        <div className="mb-3 flex items-center justify-between">
          <h3 id="latest-vitals-heading" className="text-lg font-semibold text-slate-900">
            Latest Vitals
          </h3>
          <Link to="/vitals" className="text-sm font-semibold text-teal-700 hover:underline">
            View history →
          </Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {summary.map(({ vitalType, latest }) => (
            <div key={vitalType.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-medium text-slate-600">{vitalType.name}</p>
                {latest?.bpClassification && <BPBadge classification={latest.bpClassification} />}
              </div>
              {latest ? (
                <>
                  <p className="mt-2 text-2xl font-bold text-slate-900">
                    {vitalType.key === 'blood_pressure' && latest.valueSecondary !== null
                      ? `${latest.valuePrimary}/${latest.valueSecondary}`
                      : latest.displayValuePrimary}{' '}
                    <span className="text-sm font-normal text-slate-600">
                      {vitalType.key === 'blood_pressure' ? 'mmHg' : latest.displayUnit}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {vitalType.key === 'blood_pressure' && latest.pulse ? `Pulse ${latest.pulse} bpm · ` : ''}
                    {new Date(latest.measuredAt).toLocaleString()}
                  </p>
                </>
              ) : (
                <p className="mt-2 text-sm text-slate-500">No readings recorded yet</p>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-teal-700">
            <Pill className="h-5 w-5" aria-hidden="true" />
            <h3 className="font-semibold text-slate-900">Automatic Medicine Tracking</h3>
          </div>
          <p className="mt-2 text-sm text-slate-600">
            Medicines, pause periods, and the read-only automatic timetable arrive in Phases 3 and 4. No daily dose taps required.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-teal-700">
            <Activity className="h-5 w-5" aria-hidden="true" />
            <h3 className="font-semibold text-slate-900">Security Status</h3>
          </div>
          <p className="mt-2 text-sm text-slate-600">
            {user.passkeyCount > 0
              ? `${user.passkeyCount} fingerprint / passkey device(s) enrolled.`
              : 'No passkey enrolled yet. Add your fingerprint or Face ID in Settings for quick sign-in.'}
          </p>
          <Link to="/settings" className="mt-2 inline-flex text-sm font-semibold text-teal-700 hover:underline">
            Manage security settings →
          </Link>
        </div>
      </section>

      {user.role === 'patient' && (
        <section className="grid gap-4 sm:grid-cols-2">
          <Link
            to="/family"
            className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 hover:border-teal-300"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
              <Users className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900">Manage Family Members</h3>
              <p className="text-sm text-slate-600">Invite up to {user.maxFamilyMembers} total accounts and set roles.</p>
            </div>
          </Link>

          <Link
            to="/audit"
            className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 hover:border-teal-300"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900">Audit Log</h3>
              <p className="text-sm text-slate-600">Review logins, invites, passkeys, and vital sign edits.</p>
            </div>
          </Link>
        </section>
      )}

      <AddVitalModal
        open={modalOpen}
        types={types}
        initialVitalKey="blood_pressure"
        onClose={() => setModalOpen(false)}
        onSaved={(_reading, crisis) => {
          if (crisis) setCrisisBanner(crisis);
          void loadSummary();
        }}
      />
    </div>
  );
}
