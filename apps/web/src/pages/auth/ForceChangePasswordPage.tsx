import type { AuthUserDto } from '@fht/shared';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { PasskeySection } from '../../components/PasskeySection';
import { useAuth } from '../../contexts/AuthContext';
import { ApiError, apiRequest } from '../../lib/api';
import { AuthCard } from './AuthCard';

export function ForceChangePasswordPage() {
  const { t } = useTranslation();
  const { setSessionUser } = useAuth();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const data = await apiRequest<{ user: AuthUserDto }>('/api/v1/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      setSessionUser(data.user);
      setChanged(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update password.');
    } finally {
      setBusy(false);
    }
  }

  if (changed) {
    return (
      <AuthCard
        title="Password updated"
        subtitle="Optional: make signing in easier next time by adding your fingerprint, Face ID, or Windows Hello."
      >
        <div className="space-y-4">
          <PasskeySection compact />
          <button
            type="button"
            onClick={() => navigate('/', { replace: true })}
            className="min-h-12 w-full rounded-lg bg-slate-900 px-4 font-semibold text-white hover:bg-slate-800"
          >
            Continue to Dashboard
          </button>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard title={t('auth.forceChangeTitle')} subtitle={t('auth.forceChangeSubtitle')}>
      {error && (
        <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
          {error}
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <label htmlFor="cur-pw" className="block text-sm font-medium text-slate-800">
            {t('auth.currentPassword')}
          </label>
          <input
            id="cur-pw"
            type="password"
            required
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="mt-1 min-h-12 w-full rounded-lg border border-slate-300 px-3.5 text-slate-900"
          />
        </div>
        <div>
          <label htmlFor="new-pw" className="block text-sm font-medium text-slate-800">
            {t('auth.newPassword')}
          </label>
          <p className="text-xs text-slate-500">{t('auth.passwordHint')}</p>
          <input
            id="new-pw"
            type="password"
            required
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="mt-1 min-h-12 w-full rounded-lg border border-slate-300 px-3.5 text-slate-900"
          />
        </div>
        <div>
          <label htmlFor="confirm-pw" className="block text-sm font-medium text-slate-800">
            {t('auth.confirmPassword')}
          </label>
          <input
            id="confirm-pw"
            type="password"
            required
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="mt-1 min-h-12 w-full rounded-lg border border-slate-300 px-3.5 text-slate-900"
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="min-h-12 w-full rounded-lg bg-teal-700 px-4 font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
        >
          {busy ? 'Saving...' : t('auth.savePassword')}
        </button>
      </form>
    </AuthCard>
  );
}
