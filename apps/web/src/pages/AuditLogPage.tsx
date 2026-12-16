import type { AuditLogDto } from '@fht/shared';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { ApiError, apiRequest } from '../lib/api';

interface AuditResponse {
  items: AuditLogDto[];
  total: number;
  page: number;
  totalPages: number;
}

export function AuditLogPage() {
  const { user } = useAuth();
  const [data, setData] = useState<AuditResponse | null>(null);
  const [page, setPage] = useState(1);
  const [actionFilter, setActionFilter] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: '20' });
      if (actionFilter.trim()) params.set('action', actionFilter.trim());
      const res = await apiRequest<AuditResponse>(`/api/v1/audit?${params.toString()}`);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load audit log.');
    }
  }, [page, actionFilter]);

  useEffect(() => {
    if (user?.role === 'patient') {
      void load();
    }
  }, [load, user?.role]);

  if (user?.role !== 'patient') {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-amber-950">
        Only the Patient (Admin) can view the audit log.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Audit Log</h2>
          <p className="mt-1 text-slate-600">Immutable record of logins, invitations, passkeys, and edits.</p>
        </div>
        <input
          type="search"
          placeholder="Filter by action (e.g. login)"
          value={actionFilter}
          onChange={(e) => {
            setPage(1);
            setActionFilter(e.target.value);
          }}
          className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm"
        />
      </header>

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-slate-700">
            <tr>
              <th className="px-4 py-3 font-semibold">Time</th>
              <th className="px-4 py-3 font-semibold">Action</th>
              <th className="px-4 py-3 font-semibold">Actor</th>
              <th className="px-4 py-3 font-semibold">Entity</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data?.items.map((item) => (
              <tr key={item.id}>
                <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                  {new Date(item.createdAt).toLocaleString()}
                </td>
                <td className="px-4 py-3 font-medium text-slate-900">{item.action}</td>
                <td className="px-4 py-3 text-slate-700">{item.userName ?? item.userEmail ?? 'System'}</td>
                <td className="px-4 py-3 text-slate-600">{item.entity}</td>
              </tr>
            ))}
            {data && data.items.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                  No audit events match your filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {data && data.totalPages > 1 && (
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
            Page {data.page} of {data.totalPages}
          </span>
          <button
            type="button"
            disabled={page >= data.totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium disabled:opacity-50"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
