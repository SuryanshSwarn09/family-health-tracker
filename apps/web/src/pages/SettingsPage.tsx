import type { AuthUserDto, PatientProfileDto, TextSize } from '@fht/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { PasskeySection } from '../components/PasskeySection';
import { useAuth } from '../contexts/AuthContext';
import { ApiError, apiRequest } from '../lib/api';

export function SettingsPage() {
  const { user, setSessionUser, applyTextSize } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [textSize, setTextSize] = useState<TextSize>(user?.textSize ?? 'standard');
  const [personalMsg, setPersonalMsg] = useState<string | null>(null);
  const [personalErr, setPersonalErr] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);

  const [profile, setProfile] = useState<PatientProfileDto | null>(null);
  const [patientMsg, setPatientMsg] = useState<string | null>(null);
  const [patientErr, setPatientErr] = useState<string | null>(null);

  const loadProfile = useCallback(async () => {
    try {
      const data = await apiRequest<{ profile: PatientProfileDto }>('/api/v1/profile');
      setProfile(data.profile);
    } catch {
      // ignore if viewer/error
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  async function savePersonal(e: FormEvent) {
    e.preventDefault();
    setPersonalErr(null);
    setPersonalMsg(null);
    try {
      const data = await apiRequest<{ user: AuthUserDto }>('/api/v1/me/settings', {
        method: 'PATCH',
        body: { name, phone: phone || null, textSize },
      });
      setSessionUser(data.user);
      setPersonalMsg('Your preferences have been saved.');
    } catch (err) {
      setPersonalErr(err instanceof ApiError ? err.message : 'Failed to save preferences.');
    }
  }

  async function savePassword(e: FormEvent) {
    e.preventDefault();
    setPwErr(null);
    setPwMsg(null);
    try {
      const data = await apiRequest<{ user: AuthUserDto }>('/api/v1/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      setSessionUser(data.user);
      setCurrentPassword('');
      setNewPassword('');
      setPwMsg('Password updated. Other active sessions were signed out.');
    } catch (err) {
      setPwErr(err instanceof ApiError ? err.message : 'Failed to change password.');
    }
  }

  async function savePatientProfile(e: FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setPatientErr(null);
    setPatientMsg(null);
    try {
      const data = await apiRequest<{ profile: PatientProfileDto }>('/api/v1/profile', {
        method: 'PATCH',
        body: {
          name: profile.name,
          dob: profile.dob || null,
          bloodGroup: profile.bloodGroup || null,
          allergies: profile.allergies || null,
          emergencyContact: profile.emergencyContact || null,
          doctorInfo: profile.doctorInfo || null,
          timezone: profile.timezone,
          maxFamilyMembers: profile.maxFamilyMembers,
          preferredUnits: profile.preferredUnits,
          bpThresholds: profile.bpThresholds,
        },
      });
      setProfile(data.profile);
      setPatientMsg('Patient profile saved.');
    } catch (err) {
      setPatientErr(err instanceof ApiError ? err.message : 'Failed to save patient profile.');
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h2 className="text-2xl font-bold text-slate-900">Settings</h2>
        <p className="mt-1 text-slate-600">Manage text size, password, passkeys, and profile details.</p>
      </header>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="text-base font-semibold text-slate-900">Your Preferences</h3>
        {personalErr && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-900">{personalErr}</p>}
        {personalMsg && <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{personalMsg}</p>}
        <form onSubmit={(e) => void savePersonal(e)} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="pref-name" className="block text-sm font-medium text-slate-800">Display name</label>
              <input
                id="pref-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3"
              />
            </div>
            <div>
              <label htmlFor="pref-phone" className="block text-sm font-medium text-slate-800">Phone (optional)</label>
              <input
                id="pref-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3"
              />
            </div>
          </div>

          <div>
            <span className="block text-sm font-medium text-slate-800">Text size</span>
            <div className="mt-2 flex flex-wrap gap-2">
              {(['standard', 'large', 'xl'] as TextSize[]).map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => {
                    setTextSize(size);
                    applyTextSize(size);
                  }}
                  className={`min-h-11 rounded-lg border px-4 font-medium ${
                    textSize === size
                      ? 'border-teal-700 bg-teal-50 text-teal-900'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {size === 'standard' ? 'Standard (A)' : size === 'large' ? 'Large (A+)' : 'Extra Large (A++)'}
                </button>
              ))}
            </div>
          </div>

          <button type="submit" className="min-h-11 rounded-lg bg-teal-700 px-5 font-semibold text-white hover:bg-teal-800">
            Save preferences
          </button>
        </form>
      </section>

      <PasskeySection />

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="text-base font-semibold text-slate-900">Change Password</h3>
        {pwErr && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-900">{pwErr}</p>}
        {pwMsg && <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{pwMsg}</p>}
        <form onSubmit={(e) => void savePassword(e)} className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="sec-cur-pw" className="block text-sm font-medium text-slate-800">Current password</label>
            <input
              id="sec-cur-pw"
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3"
            />
          </div>
          <div>
            <label htmlFor="sec-new-pw" className="block text-sm font-medium text-slate-800">New password</label>
            <input
              id="sec-new-pw"
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3"
            />
          </div>
          <div className="sm:col-span-2">
            <button type="submit" className="min-h-11 rounded-lg bg-slate-900 px-5 font-semibold text-white hover:bg-slate-800">
              Update password
            </button>
          </div>
        </form>
      </section>

      {user?.role === 'patient' && profile && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-base font-semibold text-slate-900">Patient Profile &amp; Group Settings</h3>
          {patientErr && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-900">{patientErr}</p>}
          {patientMsg && <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{patientMsg}</p>}
          <form onSubmit={(e) => void savePatientProfile(e)} className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="pat-name" className="block text-sm font-medium text-slate-800">Patient name</label>
              <input
                id="pat-name"
                type="text"
                value={profile.name}
                onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3"
              />
            </div>
            <div>
              <label htmlFor="pat-dob" className="block text-sm font-medium text-slate-800">Date of birth</label>
              <input
                id="pat-dob"
                type="date"
                value={profile.dob ?? ''}
                onChange={(e) => setProfile({ ...profile, dob: e.target.value || null })}
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3"
              />
            </div>
            <div>
              <label htmlFor="pat-tz" className="block text-sm font-medium text-slate-800">Timezone (IANA)</label>
              <input
                id="pat-tz"
                type="text"
                value={profile.timezone}
                onChange={(e) => setProfile({ ...profile, timezone: e.target.value })}
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3"
              />
            </div>
            <div>
              <label htmlFor="pat-blood" className="block text-sm font-medium text-slate-800">Blood group</label>
              <input
                id="pat-blood"
                type="text"
                value={profile.bloodGroup ?? ''}
                onChange={(e) => setProfile({ ...profile, bloodGroup: e.target.value || null })}
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3"
              />
            </div>
            <div>
              <label htmlFor="pat-max" className="block text-sm font-medium text-slate-800">Max family accounts</label>
              <input
                id="pat-max"
                type="number"
                min={1}
                max={20}
                value={profile.maxFamilyMembers}
                onChange={(e) => setProfile({ ...profile, maxFamilyMembers: Number(e.target.value) })}
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3"
              />
            </div>
            <div>
              <label htmlFor="pat-emerg" className="block text-sm font-medium text-slate-800">Emergency contact</label>
              <input
                id="pat-emerg"
                type="text"
                value={profile.emergencyContact ?? ''}
                onChange={(e) => setProfile({ ...profile, emergencyContact: e.target.value || null })}
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="pat-doctor" className="block text-sm font-medium text-slate-800">Doctor details</label>
              <input
                id="pat-doctor"
                type="text"
                value={profile.doctorInfo ?? ''}
                onChange={(e) => setProfile({ ...profile, doctorInfo: e.target.value || null })}
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="pat-allergies" className="block text-sm font-medium text-slate-800">Allergies</label>
              <textarea
                id="pat-allergies"
                rows={2}
                value={profile.allergies ?? ''}
                onChange={(e) => setProfile({ ...profile, allergies: e.target.value || null })}
                className="mt-1 w-full rounded-lg border border-slate-300 p-3"
              />
            </div>

            <div className="sm:col-span-2 border-t border-slate-200 pt-4">
              <h4 className="text-sm font-semibold text-slate-900">Preferred Measurement Units</h4>
              <p className="text-xs text-slate-600">Readings keep their entered unit and convert automatically in history, charts, and exports.</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="unit-sugar" className="block text-xs font-medium text-slate-700">Blood sugar</label>
                  <select
                    id="unit-sugar"
                    value={profile.preferredUnits.bloodSugar}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        preferredUnits: { ...profile.preferredUnits, bloodSugar: e.target.value as 'mg/dL' | 'mmol/L' },
                      })
                    }
                    className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
                  >
                    <option value="mg/dL">mg/dL</option>
                    <option value="mmol/L">mmol/L</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="unit-weight" className="block text-xs font-medium text-slate-700">Weight</label>
                  <select
                    id="unit-weight"
                    value={profile.preferredUnits.weight}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        preferredUnits: { ...profile.preferredUnits, weight: e.target.value as 'kg' | 'lb' },
                      })
                    }
                    className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
                  >
                    <option value="kg">kg</option>
                    <option value="lb">lb</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="unit-temp" className="block text-xs font-medium text-slate-700">Temperature</label>
                  <select
                    id="unit-temp"
                    value={profile.preferredUnits.temperature}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        preferredUnits: { ...profile.preferredUnits, temperature: e.target.value as 'C' | 'F' },
                      })
                    }
                    className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
                  >
                    <option value="C">°C</option>
                    <option value="F">°F</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="sm:col-span-2 border-t border-slate-200 pt-4">
              <h4 className="text-sm font-semibold text-slate-900">Blood Pressure Thresholds (AHA 2017 defaults)</h4>
              <p className="text-xs text-slate-600">Adjust only if your doctor gives you different target numbers.</p>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label htmlFor="bp-el-min" className="block text-xs font-medium text-slate-700">Elevated sys min</label>
                  <input id="bp-el-min" type="number" value={profile.bpThresholds.elevatedSysMin} onChange={(e) => setProfile({ ...profile, bpThresholds: { ...profile.bpThresholds, elevatedSysMin: Number(e.target.value) } })} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2.5 text-sm" />
                </div>
                <div>
                  <label htmlFor="bp-el-max" className="block text-xs font-medium text-slate-700">Elevated sys max</label>
                  <input id="bp-el-max" type="number" value={profile.bpThresholds.elevatedSysMax} onChange={(e) => setProfile({ ...profile, bpThresholds: { ...profile.bpThresholds, elevatedSysMax: Number(e.target.value) } })} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2.5 text-sm" />
                </div>
                <div>
                  <label htmlFor="bp-s1-sys" className="block text-xs font-medium text-slate-700">Stage 1 sys ≥</label>
                  <input id="bp-s1-sys" type="number" value={profile.bpThresholds.stage1SysMin} onChange={(e) => setProfile({ ...profile, bpThresholds: { ...profile.bpThresholds, stage1SysMin: Number(e.target.value) } })} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2.5 text-sm" />
                </div>
                <div>
                  <label htmlFor="bp-s1-dia" className="block text-xs font-medium text-slate-700">Stage 1 dia ≥</label>
                  <input id="bp-s1-dia" type="number" value={profile.bpThresholds.stage1DiaMin} onChange={(e) => setProfile({ ...profile, bpThresholds: { ...profile.bpThresholds, stage1DiaMin: Number(e.target.value) } })} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2.5 text-sm" />
                </div>
                <div>
                  <label htmlFor="bp-s2-sys" className="block text-xs font-medium text-slate-700">Stage 2 sys ≥</label>
                  <input id="bp-s2-sys" type="number" value={profile.bpThresholds.stage2SysMin} onChange={(e) => setProfile({ ...profile, bpThresholds: { ...profile.bpThresholds, stage2SysMin: Number(e.target.value) } })} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2.5 text-sm" />
                </div>
                <div>
                  <label htmlFor="bp-s2-dia" className="block text-xs font-medium text-slate-700">Stage 2 dia ≥</label>
                  <input id="bp-s2-dia" type="number" value={profile.bpThresholds.stage2DiaMin} onChange={(e) => setProfile({ ...profile, bpThresholds: { ...profile.bpThresholds, stage2DiaMin: Number(e.target.value) } })} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2.5 text-sm" />
                </div>
                <div>
                  <label htmlFor="bp-cr-sys" className="block text-xs font-medium text-slate-700">Crisis sys &gt;</label>
                  <input id="bp-cr-sys" type="number" value={profile.bpThresholds.crisisSysAbove} onChange={(e) => setProfile({ ...profile, bpThresholds: { ...profile.bpThresholds, crisisSysAbove: Number(e.target.value) } })} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2.5 text-sm" />
                </div>
                <div>
                  <label htmlFor="bp-cr-dia" className="block text-xs font-medium text-slate-700">Crisis dia &gt;</label>
                  <input id="bp-cr-dia" type="number" value={profile.bpThresholds.crisisDiaAbove} onChange={(e) => setProfile({ ...profile, bpThresholds: { ...profile.bpThresholds, crisisDiaAbove: Number(e.target.value) } })} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2.5 text-sm" />
                </div>
              </div>
            </div>
            <div className="sm:col-span-2">
              <button type="submit" className="min-h-11 rounded-lg bg-teal-700 px-5 font-semibold text-white hover:bg-teal-800">
                Save patient profile
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
