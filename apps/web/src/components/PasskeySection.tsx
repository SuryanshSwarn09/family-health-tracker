import { browserSupportsWebAuthn, startRegistration } from '@simplewebauthn/browser';
import type { PasskeyDto } from '@fht/shared';
import { Fingerprint, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { ApiError, apiRequest } from '../lib/api';

export function PasskeySection({ compact = false }: { compact?: boolean }) {
  const { refreshMe } = useAuth();
  const [passkeys, setPasskeys] = useState<PasskeyDto[]>([]);
  const [loading, setLoading] = useState(!compact);
  const [label, setLabel] = useState('This device');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [removePassword, setRemovePassword] = useState('');

  const supported = browserSupportsWebAuthn();

  const loadPasskeys = useCallback(async () => {
    try {
      const data = await apiRequest<{ passkeys: PasskeyDto[] }>('/api/v1/auth/passkeys');
      setPasskeys(data.passkeys);
    } catch {
      // handled silently on compact mode
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!compact) {
      void loadPasskeys();
    }
  }, [compact, loadPasskeys]);

  async function handleEnroll(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const { options } = await apiRequest<{ options: Record<string, unknown> }>(
        '/api/v1/auth/passkeys/register/options',
        { method: 'POST', body: { label: label.trim() || 'This device' } },
      );

      const attResp = await startRegistration({ optionsJSON: options as never });

      await apiRequest<{ passkey: PasskeyDto }>('/api/v1/auth/passkeys/register/verify', {
        method: 'POST',
        body: { label: label.trim() || 'This device', response: attResp },
      });

      setSuccess('Fingerprint / passkey added. You can now use it to sign in on this device.');
      setLabel('This device');
      await refreshMe();
      if (!compact) await loadPasskeys();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else if (err instanceof Error && err.name === 'NotAllowedError') {
        setError('Passkey setup was cancelled or timed out on this device.');
      } else {
        setError('Could not add a passkey on this device. You can always continue signing in with your password.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove(id: string) {
    setError(null);
    setSuccess(null);
    if (!removePassword) {
      setError('Enter your current password to remove a passkey.');
      return;
    }
    setBusy(true);
    try {
      await apiRequest(`/api/v1/auth/passkeys/${id}`, {
        method: 'DELETE',
        body: { currentPassword: removePassword },
      });
      setRemovingId(null);
      setRemovePassword('');
      setSuccess('Passkey removed.');
      await refreshMe();
      await loadPasskeys();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to remove passkey.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
          <Fingerprint className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <h3 className="text-base font-semibold text-slate-900">Fingerprint / Face ID / Windows Hello (Passkeys)</h3>
          <p className="mt-1 text-sm text-slate-600">
            Use your device&apos;s built-in biometric lock or PIN to sign in securely. Your email and password always work as a backup.
          </p>
        </div>
      </div>

      {!supported && (
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          This browser or device does not support passkeys. Password login continues to work normally.
        </p>
      )}

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          {success}
        </p>
      )}

      {supported && (
        <form onSubmit={(e) => void handleEnroll(e)} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label htmlFor="passkey-label" className="block text-sm font-medium text-slate-800">
              Device name
            </label>
            <input
              id="passkey-label"
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Mom's phone or Windows Hello"
              maxLength={80}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 text-slate-900"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{busy ? 'Setting up...' : 'Add Passkey'}</span>
          </button>
        </form>
      )}

      {!compact && (
        <div className="mt-5 border-t border-slate-200 pt-4">
          <h4 className="text-sm font-semibold text-slate-800">Saved passkeys</h4>
          {loading ? (
            <p className="mt-2 text-sm text-slate-500">Loading saved passkeys...</p>
          ) : passkeys.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">No passkeys enrolled yet.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {passkeys.map((pk) => (
                <li key={pk.id} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-medium text-slate-900">{pk.label}</p>
                      <p className="text-xs text-slate-500">
                        Added {new Date(pk.createdAt).toLocaleDateString()}
                        {pk.lastUsedAt ? ` · Last used ${new Date(pk.lastUsedAt).toLocaleDateString()}` : ' · Never used yet'}
                        {pk.backedUp ? ' · Synced' : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setRemovingId(removingId === pk.id ? null : pk.id);
                        setRemovePassword('');
                      }}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-red-200 px-3 text-sm font-medium text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  </div>
                  {removingId === pk.id && (
                    <div className="mt-3 flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-end">
                      <div className="flex-1">
                        <label htmlFor={`rm-pw-${pk.id}`} className="block text-xs font-medium text-slate-700">
                          Confirm current password to remove
                        </label>
                        <input
                          id={`rm-pw-${pk.id}`}
                          type="password"
                          value={removePassword}
                          onChange={(e) => setRemovePassword(e.target.value)}
                          className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRemove(pk.id)}
                        className="min-h-10 rounded-lg bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60"
                      >
                        Confirm remove
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
