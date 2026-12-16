import type { AuthUserDto } from '@fht/shared';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { ApiError, apiRequest } from '../../lib/api';
import { AuthCard } from './AuthCard';

export function AcceptInvitePage() {
  const { t } = useTranslation();
  const { setSessionUser } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!token) {
      setError('Invitation link is missing its token.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const data = await apiRequest<{ user: AuthUserDto; csrfToken: string }>('/api/v1/auth/accept-invite', {
        method: 'POST',
        body: { token, name, phone, password },
      });
      setSessionUser(data.user, data.csrfToken);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to accept invitation.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title={t('auth.acceptInviteTitle')} subtitle={t('auth.acceptInviteSubtitle')}>
      {error && (
        <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
          {error}
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <label htmlFor="invite-name" className="block text-sm font-medium text-slate-800">
            Your name
          </label>
          <input
            id="invite-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 min-h-12 w-full rounded-lg border border-slate-300 px-3.5 text-slate-900"
          />
        </div>
        <div>
          <label htmlFor="invite-phone" className="block text-sm font-medium text-slate-800">
            Phone (optional)
          </label>
          <input
            id="invite-phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="mt-1 min-h-12 w-full rounded-lg border border-slate-300 px-3.5 text-slate-900"
          />
        </div>
        <div>
          <label htmlFor="invite-password" className="block text-sm font-medium text-slate-800">
            {t('auth.newPassword')}
          </label>
          <p className="text-xs text-slate-500">{t('auth.passwordHint')}</p>
          <input
            id="invite-password"
            type="password"
            required
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 min-h-12 w-full rounded-lg border border-slate-300 px-3.5 text-slate-900"
          />
        </div>
        <div>
          <label htmlFor="invite-confirm" className="block text-sm font-medium text-slate-800">
            {t('auth.confirmPassword')}
          </label>
          <input
            id="invite-confirm"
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
          {busy ? 'Creating account...' : 'Create account'}
        </button>
      </form>
    </AuthCard>
  );
}
