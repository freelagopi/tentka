import { useQuery } from '@tanstack/react-query';
import { FileSearch, Search } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { AdminAuditLogEntry, fetchAdminAuditLogs } from './adminApi';

export function AdminAuditLogsPage() {
  const [q, setQ] = useState('');
  const [entityType, setEntityType] = useState('');
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const [selectedLog, setSelectedLog] = useState<AdminAuditLogEntry | null>(null);

  const logsQuery = useQuery({
    queryKey: ['admin-audit-logs', q, entityType, action, page],
    queryFn: () =>
      fetchAdminAuditLogs({
        q: q.trim() || undefined,
        entityType: entityType || undefined,
        action: action.trim() || undefined,
        page,
        limit: 20,
      }),
  });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-brand-ink">Immutable Audit Log Explorer</h2>
        <p className="text-sm text-zinc-600">
          Append-only governance and security event stream with automatic secret/PII redaction.
        </p>
      </div>

      <Card className="grid gap-3 sm:grid-cols-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-zinc-400" />
          <input
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Search entity ID, action, request ID…"
            aria-label="Search audit logs"
            className="h-10 w-full rounded-xl border border-border-subtle bg-surface-canvas pl-9 pr-3 text-sm"
          />
        </div>

        <select
          aria-label="Filter by entity type"
          value={entityType}
          onChange={(e) => {
            setEntityType(e.target.value);
            setPage(1);
          }}
          className="h-10 rounded-xl border border-border-subtle bg-surface-canvas px-3 text-sm"
        >
          <option value="">All Entities</option>
          <option value="Vendor">Vendor</option>
          <option value="VendorKycDocument">Vendor KYC Document</option>
          <option value="User">User / Customer</option>
          <option value="Category">Category</option>
          <option value="PlatformConfig">PlatformConfig</option>
          <option value="Equipment">Equipment</option>
          <option value="Route">Security / RBAC</option>
        </select>

        <input
          type="text"
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            setPage(1);
          }}
          placeholder="Exact action code (optional)…"
          aria-label="Filter by action code"
          className="h-10 rounded-xl border border-border-subtle bg-surface-canvas px-3 text-sm"
        />
      </Card>

      {logsQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : logsQuery.isError ? (
        <ErrorState title="Could not load audit logs" onRetry={() => void logsQuery.refetch()} />
      ) : logsQuery.data && logsQuery.data.items.length === 0 ? (
        <EmptyState
          icon={<FileSearch className="h-6 w-6" />}
          title="No matching audit events"
          description="Try clearing search or entity filters."
        />
      ) : logsQuery.data ? (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-2xl border border-border-subtle bg-surface-card">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border-subtle bg-surface-canvas uppercase text-zinc-500">
                  <th className="px-4 py-3 font-semibold">Timestamp (UTC)</th>
                  <th className="px-4 py-3 font-semibold">Actor</th>
                  <th className="px-4 py-3 font-semibold">Action</th>
                  <th className="px-4 py-3 font-semibold">Entity</th>
                  <th className="px-4 py-3 font-semibold">Request ID</th>
                  <th className="px-4 py-3 text-right font-semibold">Payload</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {logsQuery.data.items.map((log) => {
                  const actorEmail =
                    log.actorId && typeof log.actorId === 'object' ? log.actorId.email : '—';
                  return (
                    <tr key={log._id} className="hover:bg-zinc-50/70">
                      <td className="px-4 py-2.5 font-mono text-zinc-600">
                        {new Date(log.createdAt).toISOString().replace('T', ' ').slice(0, 19)}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="font-medium text-brand-ink">{log.actorRole}</span>
                        <p className="text-[11px] text-zinc-500">{actorEmail}</p>
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone="neutral">{log.action}</Badge>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-zinc-700">
                        {log.entityType}
                        {log.entityId ? ` (${log.entityId.slice(-8)})` : ''}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-zinc-500">
                        {log.requestId || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <Button size="sm" variant="outline" onClick={() => setSelectedLog(log)}>
                          Inspect Diff
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-xs text-zinc-600">
            <span>
              Page {logsQuery.data.meta.page} of {logsQuery.data.meta.totalPages} (
              {logsQuery.data.meta.total} total)
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= logsQuery.data.meta.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      <Modal
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={`Audit Entry — ${selectedLog?.action ?? ''}`}
      >
        {selectedLog && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-surface-canvas p-3">
              <div>
                <span className="text-zinc-500">Entity:</span>{' '}
                <strong>{selectedLog.entityType}</strong>
              </div>
              <div>
                <span className="text-zinc-500">Request ID:</span>{' '}
                <strong className="font-mono">{selectedLog.requestId || '—'}</strong>
              </div>
            </div>
            <div>
              <p className="mb-1 font-semibold text-brand-ink">Before State</p>
              <pre className="max-h-36 overflow-auto rounded-xl bg-zinc-950 p-2.5 text-[11px] text-zinc-100">
                {JSON.stringify(selectedLog.beforeState ?? null, null, 2)}
              </pre>
            </div>
            <div>
              <p className="mb-1 font-semibold text-brand-ink">After State</p>
              <pre className="max-h-36 overflow-auto rounded-xl bg-zinc-950 p-2.5 text-[11px] text-zinc-100">
                {JSON.stringify(selectedLog.afterState ?? null, null, 2)}
              </pre>
            </div>
            <div>
              <p className="mb-1 font-semibold text-brand-ink">Metadata</p>
              <pre className="max-h-36 overflow-auto rounded-xl bg-zinc-950 p-2.5 text-[11px] text-zinc-100">
                {JSON.stringify(selectedLog.metadata ?? null, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
