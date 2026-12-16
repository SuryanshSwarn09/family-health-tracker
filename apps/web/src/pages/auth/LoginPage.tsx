import { browserSupportsWebAuthn, startAuthentication } from '@simplewebauthn/browser';
import type { AuthUserDto } from '@fht/shared';
import { Fingerprint } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { ApiError, apiRequest } from '../../lib/api';
import { AuthCard } from './AuthCard';

export function LoginPage() {
  const { t } = useTranslation();
  const { setSessionUser } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const supportsPasskeys = browserSupportsWebAuthn();

  async function handlePasswordLogin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const data = await apiRequest<{ user: AuthUserDto; csrfToken: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      setSessionUser(data.user, data.csrfToken);
      navigate(data.user.mustChangePassword ? '/change-password' : '/', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in right now.');
    } finally {
      setBusy(false);
    }
  }

  async function handlePasskeyLogin() {
    setError(null);
    setPasskeyBusy(true);
    try {
      const { challengeId, options } = await apiRequest<{
        challengeId: string;
        options: Record<string, unknown>;
      }>('/api/v1/auth/passkeys/login/options', {
        method: 'POST',
        body: { email: email.trim() || undefined },
      });

      const assertion = await startAuthentication({ optionsJSON: options as never });

      const data = await apiRequest<{ user: AuthUserDto; csrfToken: string }>('/api/v1/auth/passkeys/login/verify', {
        method: 'POST',
        body: { challengeId, response: assertion },
      });
      setSessionUser(data.user, data.csrfToken);
      navigate(data.user.mustChangePassword ? '/change-password' : '/', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else if (err instanceof Error && err.name === 'NotAllowedError') {
        setError('Fingerprint / passkey sign-in was cancelled. You can use your password instead.');
      } else {
        setError('Passkey sign-in did not complete. Please sign in with your email and password.');
      }
    } finally {
      setPasskeyBusy(false);
    }
  }

  return (
    <AuthCard title={t('auth.signInTitle')} subtitle={t('auth.signInSubtitle')}>
      {error && (
        <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-900">
          {error}
        </div>
      )}

      {supportsPasskeys && (
        <div className="mb-5">
          <button
            type="button"
            disabled={passkeyBusy || busy}
            onClick={() => void handlePasskeyLogin()}
            className="flex min-h-12 w-full items-center justify-center gap-2.5 rounded-lg border-2 border-teal-700 bg-teal-50 px-4 font-semibold text-teal-900 hover:bg-teal-100 disabled:opacity-60"
          >
            <Fingerprint className="h-5 w-5" aria-hidden="true" />
            <span>{passkeyBusy ? 'Waiting for device...' : t('auth.passkeyButton')}</span>
          </button>
          <div className="relative my-5 text-center">
            <div className="absolute inset-0 flex items-center" aria-hidden="true">
              <div className="w-full border-t border-slate-200" />
            </div>
            <span className="relative bg-white px-3 text-xs font-medium uppercase tracking-wide text-slate-500">
              or use password
            </span>
          </div>
        </div>
      )}

      <form onSubmit={(e) => void handlePasswordLogin(e)} className="space-y-4">
        <div>
          <label htmlFor="login-email" className="block text-sm font-medium text-slate-800">
            {t('auth.email')}
          </label>
          <input
            id="login-email"
            type="email"
            autoComplete="email webauthn"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 min-h-12 w-full rounded-lg border border-slate-300 px-3.5 text-slate-900"
          />
        </div>

        <div>
          <label htmlFor="login-password" className="block text-sm font-medium text-slate-800">
            {t('auth.password')}
          </label>
          <input
            id="login-password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 min-h-12 w-full rounded-lg border border-slate-300 px-3.5 text-slate-900"
          />
        </div>

        <button
          type="submit"
          disabled={busy || passkeyBusy}
          className="min-h-12 w-full rounded-lg bg-teal-700 px-4 font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
        >
          {busy ? 'Signing in...' : t('auth.signInButton')}
        </button>
      </form>

      <div className="mt-4 text-center">
        <Link to="/forgot-password" className="text-sm font-medium text-teal-700 hover:underline">
          {t('auth.forgotPassword')}
        </Link>
      </div>
    </AuthCard>
  );
}
