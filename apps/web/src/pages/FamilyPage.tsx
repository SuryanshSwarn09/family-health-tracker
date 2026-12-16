import type { FamilyMemberDto, PendingInviteDto } from '@fht/shared';
import { UserPlus, X } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { ApiError, apiRequest } from '../lib/api';

interface FamilyResponse {
  familyName: string;
  maxMembers: number;
  members: FamilyMemberDto[];
  pendingInvites: PendingInviteDto[];
}

export function FamilyPage() {
  const { user } = useAuth();
  const [data, setData] = useState<FamilyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'caregiver' | 'viewer'>('caregiver');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<FamilyResponse>('/api/v1/family/members');
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load family members.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'patient') {
      void load();
    }
  }, [load, user?.role]);

  if (user?.role !== 'patient') {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-amber-950">
        Only the Patient (Admin) can manage family members and invitations.
      </div>
    );
  }

  async function handleInvite(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ emailStatus: string }>('/api/v1/family/invites', {
        method: 'POST',
        body: { name: inviteName, email: inviteEmail, role: inviteRole },
      });
      setInviteName('');
      setInviteEmail('');
      setNotice(
        res.emailStatus === 'sent'
          ? 'Invitation sent! (In local dev without SMTP, inspect the email in /api/v1/dev/emails.)'
          : 'Invitation created, though email delivery failed — check SMTP settings.',
      );
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to invite member.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRoleChange(memberId: string, role: 'caregiver' | 'viewer') {
    setError(null);
    try {
      await apiRequest(`/api/v1/family/members/${memberId}`, { method: 'PATCH', body: { role } });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update role.');
    }
  }

  async function handleToggleActive(member: FamilyMemberDto) {
    setError(null);
    try {
      await apiRequest(`/api/v1/family/members/${member.id}`, {
        method: 'PATCH',
        body: { isActive: !member.isActive },
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update member status.');
    }
  }

  async function handleRemove(member: FamilyMemberDto) {
    if (!window.confirm(`Remove ${member.name} (${member.email}) from the family group? This ends their access immediately.`)) {
      return;
    }
    setError(null);
    try {
      await apiRequest(`/api/v1/family/members/${member.id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not remove member.');
    }
  }

  async function handleRevokeInvite(id: string) {
    setError(null);
    try {
      await apiRequest(`/api/v1/family/invites/${id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not revoke invitation.');
    }
  }

  const activeCount = data?.members.filter((m) => m.isActive).length ?? 0;
  const usedSlots = activeCount + (data?.pendingInvites.length ?? 0);

  return (
    <div className="space-y-6">
      <header>
        <h2 className="text-2xl font-bold text-slate-900">Family Members</h2>
        <p className="mt-1 text-slate-600">
          {data ? `${usedSlots} of ${data.maxMembers} account slots used (active members + pending invites).` : 'Manage who can view or update records.'}
        </p>
      </header>

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {notice}
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <UserPlus className="h-5 w-5 text-teal-700" aria-hidden="true" />
          <h3 className="text-base font-semibold text-slate-900">Invite a family member</h3>
        </div>
        <form onSubmit={(e) => void handleInvite(e)} className="mt-4 grid gap-3 sm:grid-cols-4">
          <input
            type="text"
            required
            placeholder="Full name"
            value={inviteName}
            onChange={(e) => setInviteName(e.target.value)}
            className="min-h-11 rounded-lg border border-slate-300 px-3"
          />
          <input
            type="email"
            required
            placeholder="Email address"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            className="min-h-11 rounded-lg border border-slate-300 px-3"
          />
          <select
            value={inviteRole}
            onChange={(e) => setInviteRole(e.target.value as 'caregiver' | 'viewer')}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3"
          >
            <option value="caregiver">Caregiver</option>
            <option value="viewer">Viewer (read-only)</option>
          </select>
          <button
            type="submit"
            disabled={submitting || (data !== null && usedSlots >= data.maxMembers)}
            className="min-h-11 rounded-lg bg-teal-700 px-4 font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {submitting ? 'Sending...' : 'Send invite'}
          </button>
        </form>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="text-base font-semibold text-slate-900">Members</h3>
        {loading ? (
          <p className="mt-3 text-sm text-slate-500">Loading...</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-200">
            {data?.members.map((member) => (
              <li key={member.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-semibold text-slate-900">
                    {member.name}{' '}
                    {!member.isActive && (
                      <span className="ml-2 rounded-full bg-slate-200 px-2 py-0.5 text-xs font-medium text-slate-700">
                        Inactive
                      </span>
                    )}
                  </p>
                  <p className="text-sm text-slate-600">{member.email}</p>
                </div>

                {member.role === 'patient' ? (
                  <span className="inline-flex w-fit rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800 border border-teal-200">
                    Patient (Admin)
                  </span>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`Role for ${member.name}`}
                      value={member.role}
                      onChange={(e) => void handleRoleChange(member.id, e.target.value as 'caregiver' | 'viewer')}
                      className="min-h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
                    >
                      <option value="caregiver">Caregiver</option>
                      <option value="viewer">Viewer</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => void handleToggleActive(member)}
                      className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-100"
                    >
                      {member.isActive ? 'Deactivate' : 'Reactivate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRemove(member)}
                      className="min-h-10 rounded-lg border border-red-200 px-3 text-sm font-medium text-red-700 hover:bg-red-50"
                    >
                      Remove
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {data && data.pendingInvites.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-base font-semibold text-slate-900">Pending Invitations</h3>
          <ul className="mt-3 divide-y divide-slate-200">
            {data.pendingInvites.map((inv) => (
              <li key={inv.id} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium text-slate-900">{inv.email}</p>
                  <p className="text-xs text-slate-500">
                    Role: {inv.role} · Expires {new Date(inv.expiresAt).toLocaleString()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRevokeInvite(inv.id)}
                  className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-slate-300 px-3 text-sm text-slate-700 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  <span>Revoke</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
