import { Activity, HeartPulse, Pill, ShieldCheck, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DisclaimerBanner } from '../components/DisclaimerBanner';
import { useAuth } from '../contexts/AuthContext';

export function DashboardPage() {
  const { user } = useAuth();
  if (!user) return null;

  return (
    <div className="space-y-6">
      <header>
        <h2 className="text-2xl font-bold text-slate-900">Hello, {user.name}</h2>
        <p className="mt-1 text-slate-600">
          {user.familyName} · Signed in as{' '}
          <span className="font-medium capitalize text-slate-800">{user.role}</span>
        </p>
      </header>

      <DisclaimerBanner />

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-teal-700">
            <HeartPulse className="h-5 w-5" aria-hidden="true" />
            <h3 className="font-semibold text-slate-900">Vitals Tracking</h3>
          </div>
          <p className="mt-2 text-sm text-slate-600">
            Blood pressure, pulse, weight, blood sugar, temperature, and SpO2 entry arrives in Phase 2.
          </p>
        </div>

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
          <Link to="/settings" className="mt-3 inline-flex text-sm font-semibold text-teal-700 hover:underline">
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
              <p className="text-sm text-slate-600">Review logins, invites, passkey events, and setting changes.</p>
            </div>
          </Link>
        </section>
      )}
    </div>
  );
}
