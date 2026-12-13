import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, FileCheck2, Lock, Search, ShieldCheck, XCircle } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { extractApiErrorMessage } from '@/lib/axios';
import { useToastStore } from '@/stores/useToastStore';
import {
  AdminKycSubmissionItem,
  decideAdminVendorKyc,
  fetchAdminKycQueue,
  fetchAdminKycSignedUrl,
} from './adminApi';

export function AdminKycPage() {
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.pushToast);

  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('SUBMITTED');
  const [page, setPage] = useState(1);
  const [modalTarget, setModalTarget] = useState<{
    vendor: AdminKycSubmissionItem;
    decision: 'VERIFIED' | 'REJECTED';
  } | null>(null);
  const [reason, setReason] = useState('');
  const debouncedQ = useDebouncedValue(q.trim(), 300);

  const kycQuery = useQuery({
    queryKey: ['admin-kyc-queue', debouncedQ, statusFilter, page],
    queryFn: () =>
      fetchAdminKycQueue({
        q: debouncedQ || undefined,
        verificationStatus: statusFilter,
        page,
        limit: 12,
      }),
  });

  const decisionMutation = useMutation({
    mutationFn: async () => {
      if (!modalTarget) return;
      return decideAdminVendorKyc(modalTarget.vendor.vendorId, {
        decision: modalTarget.decision,
        reason: reason.trim(),
      });
    },
    onSuccess: () => {
      pushToast({ variant: 'success', title: 'KYC verification decision saved' });
      setModalTarget(null);
      setReason('');
      void queryClient.invalidateQueries({ queryKey: ['admin-kyc-queue'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-vendors'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-analytics'] });
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'KYC decision failed',
        description: extractApiErrorMessage(err),
      });
    },
  });

  const openSignedDoc = async (vendorId: string, docId: string) => {
    try {
      const signed = await fetchAdminKycSignedUrl(vendorId, docId);
      window.open(signed.signedUrl, '_blank', 'noopener,noreferrer');
      pushToast({
        variant: 'info',
        title: '60s signed URL generated & audited',
        description: `Expires at ${new Date(signed.expiresAtUtc).toLocaleTimeString()}`,
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Private KYC download failed',
        description: extractApiErrorMessage(err),
      });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-brand-ink">Private KYC Verification Queue</h2>
        <p className="text-sm text-zinc-600">
          Inspect AES-256-GCM masked tax/bank metadata and access private Cloudinary documents via
          audited 60-second signed URLs.
        </p>
      </div>

      <Card className="grid gap-3 sm:grid-cols-3">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-zinc-400" />
          <input
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Search vendor name, owner, or city…"
            aria-label="Search KYC submissions"
            className="h-10 w-full rounded-xl border border-border-subtle bg-surface-canvas pl-9 pr-3 text-sm"
          />
        </div>
        <select
          aria-label="Filter KYC queue"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="h-10 rounded-xl border border-border-subtle bg-surface-canvas px-3 text-sm"
        >
          <option value="SUBMITTED">Pending Review (Submitted)</option>
          <option value="VERIFIED">Verified</option>
          <option value="REJECTED">Rejected</option>
          <option value="NOT_SUBMITTED">Not Submitted</option>
          <option value="ALL">All Submissions</option>
        </select>
      </Card>

      {kycQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : kycQuery.isError ? (
        <ErrorState title="Could not load KYC queue" onRetry={() => void kycQuery.refetch()} />
      ) : kycQuery.data && kycQuery.data.items.length === 0 ? (
        <EmptyState
          icon={<FileCheck2 className="h-6 w-6" />}
          title="No KYC submissions in this state"
          description="Submitted vendor KYC packets will appear here for Super Admin inspection."
        />
      ) : kycQuery.data ? (
        <div className="space-y-4">
          {kycQuery.data.items.map((item) => (
            <Card key={item.vendorId} className="space-y-4">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <div className="flex items-center gap-2">
                    <Link
                      to={`/admin/vendors/${item.vendorId}`}
                      className="text-base font-bold text-brand-ink hover:underline"
                    >
                      {item.businessName}
                    </Link>
                    <Badge
                      tone={
                        item.kyc.verificationStatus === 'VERIFIED'
                          ? 'success'
                          : item.kyc.verificationStatus === 'REJECTED'
                            ? 'danger'
                            : 'warning'
                      }
                    >
                      {item.kyc.verificationStatus}
                    </Badge>
                  </div>
                  <p className="text-xs text-zinc-500">
                    {item.ownerName} ({item.ownerEmail}) • {item.city}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={
                      !item.kyc.isEligibleForVerification ||
                      item.kyc.verificationStatus === 'VERIFIED'
                    }
                    onClick={() => setModalTarget({ vendor: item, decision: 'VERIFIED' })}
                  >
                    <ShieldCheck className="h-4 w-4" /> Verify KYC
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={item.kyc.verificationStatus === 'REJECTED'}
                    onClick={() => setModalTarget({ vendor: item, decision: 'REJECTED' })}
                  >
                    <XCircle className="h-4 w-4 text-red-600" /> Reject KYC
                  </Button>
                </div>
              </div>

              <div className="grid gap-2 rounded-xl bg-surface-canvas p-3 text-xs sm:grid-cols-4">
                <div>
                  <span className="text-zinc-500">PAN (Masked):</span>{' '}
                  <strong className="font-mono">{item.kyc.panMasked || 'Missing'}</strong>
                </div>
                <div>
                  <span className="text-zinc-500">Bank Acct:</span>{' '}
                  <strong className="font-mono">{item.kyc.bankAccountMasked || 'Missing'}</strong>
                </div>
                <div>
                  <span className="text-zinc-500">IFSC:</span>{' '}
                  <strong className="font-mono">{item.kyc.ifscCode || 'Missing'}</strong>
                </div>
                <div>
                  <span className="text-zinc-500">Completeness:</span>{' '}
                  <strong>
                    {item.kyc.isEligibleForVerification ? 'Ready (PAN + Bank Proof)' : 'Incomplete'}
                  </strong>
                </div>
              </div>

              {item.kyc.documents.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {item.kyc.documents.map((doc) => (
                    <Button
                      key={doc._id}
                      size="sm"
                      variant="outline"
                      onClick={() => void openSignedDoc(item.vendorId, doc._id)}
                    >
                      <Lock className="h-3.5 w-3.5 text-brand-secondary" />
                      {doc.docType}
                      <ExternalLink className="h-3 w-3" />
                    </Button>
                  ))}
                </div>
              )}

              {item.kyc.rejectionReason && (
                <p className="text-xs text-red-700">
                  Previous Rejection Reason: {item.kyc.rejectionReason}
                </p>
              )}
            </Card>
          ))}
        </div>
      ) : null}

      <Modal
        open={Boolean(modalTarget)}
        onClose={() => setModalTarget(null)}
        title={
          modalTarget
            ? `${modalTarget.decision === 'VERIFIED' ? 'Verify' : 'Reject'} KYC — ${modalTarget.vendor.businessName}`
            : ''
        }
      >
        <div className="space-y-4">
          <textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={
              modalTarget?.decision === 'REJECTED'
                ? 'Mandatory rejection reason (at least 10 characters)...'
                : 'Optional verification note...'
            }
            className="w-full rounded-xl border border-border-subtle p-2.5 text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setModalTarget(null)}>
              Cancel
            </Button>
            <Button
              variant={modalTarget?.decision === 'REJECTED' ? 'danger' : 'secondary'}
              isLoading={decisionMutation.isPending}
              onClick={() => decisionMutation.mutate()}
            >
              Confirm {modalTarget?.decision}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
