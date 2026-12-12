import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Lock,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useParams } from 'react-router-dom';
import { z } from 'zod';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { extractApiErrorMessage } from '@/lib/axios';
import { formatPaiseToINR } from '@/lib/format';
import { useToastStore } from '@/stores/useToastStore';
import {
  decideAdminVendorApproval,
  decideAdminVendorKyc,
  fetchAdminKycSignedUrl,
  fetchAdminVendorDetail,
  updateAdminVendorCommission,
  VendorApprovalStatus,
} from './adminApi';
import { adminVendorCommissionFormSchema, formatBpsToPercent } from './adminSchemas';

type CommissionFormValues = z.infer<typeof adminVendorCommissionFormSchema>;

export function AdminVendorDetailPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.pushToast);

  const [approvalModalStatus, setApprovalModalStatus] = useState<VendorApprovalStatus | null>(null);
  const [approvalReason, setApprovalReason] = useState('');
  const [kycModalDecision, setKycModalDecision] = useState<'VERIFIED' | 'REJECTED' | null>(null);
  const [kycReason, setKycReason] = useState('');

  const detailQuery = useQuery({
    queryKey: ['admin-vendor-detail', id],
    queryFn: () => fetchAdminVendorDetail(id!),
    enabled: Boolean(id),
  });

  const commissionForm = useForm<CommissionFormValues>({
    resolver: zodResolver(adminVendorCommissionFormSchema),
    defaultValues: {
      usePlatformDefault: true,
      commissionRateBps: 1000,
      reason: '',
    },
  });

  useEffect(() => {
    if (detailQuery.data) {
      const bps = detailQuery.data.pricingConfig.commissionRateBps;
      commissionForm.reset({
        usePlatformDefault: bps === null,
        commissionRateBps: bps ?? 1000,
        reason: '',
      });
    }
  }, [detailQuery.data, commissionForm]);

  const approvalMutation = useMutation({
    mutationFn: async () => {
      if (!id || !approvalModalStatus || !detailQuery.data) return;
      return decideAdminVendorApproval(id, {
        status: approvalModalStatus,
        expectedCurrentStatus: detailQuery.data.approvalStatus,
        reason: approvalReason.trim(),
      });
    },
    onSuccess: () => {
      pushToast({ variant: 'success', title: 'Vendor approval decision saved' });
      setApprovalModalStatus(null);
      setApprovalReason('');
      void queryClient.invalidateQueries({ queryKey: ['admin-vendor-detail', id] });
      void queryClient.invalidateQueries({ queryKey: ['admin-vendors'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-analytics'] });
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Approval transition blocked',
        description: extractApiErrorMessage(err),
      });
    },
  });

  const kycDecisionMutation = useMutation({
    mutationFn: async () => {
      if (!id || !kycModalDecision) return;
      return decideAdminVendorKyc(id, {
        decision: kycModalDecision,
        reason: kycReason.trim(),
      });
    },
    onSuccess: () => {
      pushToast({ variant: 'success', title: 'KYC verification decision recorded' });
      setKycModalDecision(null);
      setKycReason('');
      void queryClient.invalidateQueries({ queryKey: ['admin-vendor-detail', id] });
      void queryClient.invalidateQueries({ queryKey: ['admin-kyc-queue'] });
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

  const commissionMutation = useMutation({
    mutationFn: async (values: CommissionFormValues) => {
      if (!id) return;
      return updateAdminVendorCommission(id, {
        commissionRateBps: values.usePlatformDefault
          ? null
          : Number(values.commissionRateBps ?? 1000),
        reason: values.reason,
      });
    },
    onSuccess: () => {
      pushToast({ variant: 'success', title: 'Vendor commission configuration updated' });
      void queryClient.invalidateQueries({ queryKey: ['admin-vendor-detail', id] });
      void queryClient.invalidateQueries({ queryKey: ['admin-vendors'] });
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Commission update failed',
        description: extractApiErrorMessage(err),
      });
    },
  });

  const handleOpenSignedDoc = async (docId: string) => {
    if (!id) return;
    try {
      const signed = await fetchAdminKycSignedUrl(id, docId);
      window.open(signed.signedUrl, '_blank', 'noopener,noreferrer');
      pushToast({
        variant: 'info',
        title: '60-second signed KYC access logged',
        description: `Expires at ${new Date(signed.expiresAtUtc).toLocaleTimeString()}`,
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Signed KYC retrieval failed',
        description: extractApiErrorMessage(err),
      });
    }
  };

  if (detailQuery.isLoading) {
    return <Skeleton className="h-96 w-full" />;
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <ErrorState
        title="Could not load vendor governance record"
        onRetry={() => void detailQuery.refetch()}
      />
    );
  }

  const v = detailQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to="/admin/vendors"
            className="inline-flex h-9 items-center gap-1 rounded-xl border border-border-subtle bg-surface-card px-3 text-xs font-medium text-brand-ink hover:bg-zinc-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </Link>
          <div>
            <h2 className="text-xl font-bold text-brand-ink">{v.businessName}</h2>
            <p className="font-mono text-xs text-zinc-500">
              Slug: {v.slug} • ID: {v._id}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge
            tone={
              v.approvalStatus === 'APPROVED'
                ? 'success'
                : v.approvalStatus === 'PENDING_APPROVAL'
                  ? 'warning'
                  : 'danger'
            }
          >
            Vendor: {v.approvalStatus}
          </Badge>
          <Badge
            tone={
              v.kyc.verificationStatus === 'VERIFIED'
                ? 'success'
                : v.kyc.verificationStatus === 'SUBMITTED'
                  ? 'warning'
                  : 'danger'
            }
          >
            KYC: {v.kyc.verificationStatus}
          </Badge>
        </div>
      </div>

      {/* State Transition Controls */}
      <Card className="space-y-3">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h3 className="font-semibold text-brand-ink">Vendor Approval State Machine</h3>
            <p className="text-xs text-zinc-500">
              {v.approvalStatus === 'PENDING_APPROVAL' && !v.kyc.isEligibleForVerification
                ? 'Requires complete verified KYC (PAN & Bank Proof) before approving.'
                : 'Enforces atomic conditional state transitions logged immutably in AuditLog.'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {(v.approvalStatus === 'PENDING_APPROVAL' ||
              v.approvalStatus === 'REJECTED' ||
              v.approvalStatus === 'SUSPENDED') && (
              <Button
                size="sm"
                onClick={() => setApprovalModalStatus('APPROVED')}
                disabled={v.kyc.verificationStatus !== 'VERIFIED' || !v.ownerUser?.isActive}
              >
                <CheckCircle2 className="h-4 w-4" />
                {v.approvalStatus === 'SUSPENDED' ? 'Reactivate Vendor' : 'Approve Vendor'}
              </Button>
            )}
            {(v.approvalStatus === 'PENDING_APPROVAL' || v.approvalStatus === 'REJECTED') && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setApprovalModalStatus('REJECTED')}
                disabled={v.approvalStatus === 'REJECTED'}
              >
                <XCircle className="h-4 w-4 text-red-600" /> Reject
              </Button>
            )}
            {v.approvalStatus !== 'SUSPENDED' && (
              <Button
                size="sm"
                variant="danger"
                onClick={() => setApprovalModalStatus('SUSPENDED')}
              >
                <ShieldAlert className="h-4 w-4" /> Suspend Vendor
              </Button>
            )}
          </div>
        </div>
        {v.rejectionReason && (
          <p className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-800">
            <strong>Recorded Reason:</strong> {v.rejectionReason}
          </p>
        )}
      </Card>

      {/* Profile Summary & Commission Override */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-3 text-sm">
          <h3 className="font-semibold text-brand-ink">Business &amp; Owner Details</h3>
          <dl className="grid grid-cols-2 gap-2 text-xs">
            <dt className="text-zinc-500">Owner</dt>
            <dd className="font-medium text-brand-ink">{v.ownerName}</dd>
            <dt className="text-zinc-500">Email / Phone</dt>
            <dd className="font-mono text-brand-ink">
              {v.ownerUser?.email} • {v.ownerUser?.phone}
            </dd>
            <dt className="text-zinc-500">Owner Account Status</dt>
            <dd>{v.ownerUser?.isActive ? 'Active' : 'Suspended'}</dd>
            <dt className="text-zinc-500">Location &amp; Service Radius</dt>
            <dd>
              {v.address.line1}, {v.address.city} ({v.address.pincode}) • {v.serviceRadiusKm} km
            </dd>
            <dt className="text-zinc-500">Delivery &amp; Advance Defaults</dt>
            <dd className="font-mono">
              Base {formatPaiseToINR(v.pricingConfig.baseDeliveryFeePaise)} •{' '}
              {v.pricingConfig.advancePaymentPercent}% advance
            </dd>
            <dt className="text-zinc-500">Active Catalogue</dt>
            <dd>
              {v.catalogueStats.activeEquipmentCount} / {v.catalogueStats.equipmentCount} SKUs •{' '}
              {v.catalogueStats.packageCount} packages
            </dd>
          </dl>
        </Card>

        <Card className="space-y-4">
          <div>
            <h3 className="font-semibold text-brand-ink">Vendor Commission Configuration</h3>
            <p className="text-xs text-zinc-500">
              Current effective override:{' '}
              <strong className="font-mono">
                {formatBpsToPercent(v.pricingConfig.commissionRateBps)}
              </strong>
              . Never alters existing booking snapshots.
            </p>
          </div>
          <form
            onSubmit={commissionForm.handleSubmit((vals) => commissionMutation.mutate(vals))}
            className="space-y-3"
          >
            <label className="flex items-center gap-2 text-xs font-medium text-brand-ink">
              <input
                type="checkbox"
                className="h-4 w-4 accent-brand-primary"
                {...commissionForm.register('usePlatformDefault')}
              />
              Use global platform default commission rate
            </label>

            {!commissionForm.watch('usePlatformDefault') && (
              <Input
                label="Vendor Commission Rate (Basis Points: 0–5000, e.g. 1000 = 10.00%)"
                type="number"
                min={0}
                max={5000}
                error={commissionForm.formState.errors.commissionRateBps?.message}
                {...commissionForm.register('commissionRateBps')}
              />
            )}

            <Input
              label="Governance Note / Reason"
              placeholder="e.g. Promotional launch tier adjustment"
              error={commissionForm.formState.errors.reason?.message}
              {...commissionForm.register('reason')}
            />

            <Button type="submit" size="sm" isLoading={commissionMutation.isPending}>
              Save Commission Policy
            </Button>
          </form>
        </Card>
      </div>

      {/* Private KYC Inspection */}
      <Card className="space-y-4">
        <div className="flex flex-col justify-between gap-3 border-b border-border-subtle pb-3 sm:flex-row sm:items-center">
          <div>
            <h3 className="flex items-center gap-2 font-semibold text-brand-ink">
              <Lock className="h-4 w-4 text-brand-secondary" /> Private KYC Review (AES-256-GCM
              Masked)
            </h3>
            <p className="text-xs text-zinc-500">
              PAN:{' '}
              <span className="font-mono font-semibold">{v.kyc.panMasked || 'Not submitted'}</span>{' '}
              • Bank:{' '}
              <span className="font-mono font-semibold">{v.kyc.bankAccountMasked || '—'}</span> •
              IFSC: <span className="font-mono">{v.kyc.ifscCode || '—'}</span> • GSTIN:{' '}
              <span className="font-mono">{v.kyc.gstin || 'Unregistered'}</span>
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={!v.kyc.isEligibleForVerification || v.kyc.verificationStatus === 'VERIFIED'}
              onClick={() => setKycModalDecision('VERIFIED')}
            >
              <ShieldCheck className="h-4 w-4" /> Verify KYC
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={v.kyc.verificationStatus === 'REJECTED'}
              onClick={() => setKycModalDecision('REJECTED')}
            >
              Reject KYC
            </Button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {v.kyc.documents.length === 0 ? (
            <p className="text-xs text-zinc-500">No private KYC documents uploaded yet.</p>
          ) : (
            v.kyc.documents.map((doc) => (
              <div
                key={doc._id}
                className="flex items-center justify-between rounded-xl border border-border-subtle bg-surface-canvas p-3 text-xs"
              >
                <div>
                  <p className="font-semibold text-brand-ink">
                    {doc.docType} — {doc.originalFilename}
                  </p>
                  <p className="text-zinc-500">
                    {doc.mimeType} • {(doc.sizeBytes / 1024).toFixed(1)} KB •{' '}
                    {doc.verified ? 'Verified' : 'Unverified'}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleOpenSignedDoc(doc._id)}
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Signed 60s View
                </Button>
              </div>
            ))
          )}
        </div>
      </Card>

      {/* Approval & KYC History */}
      <Card className="space-y-3">
        <h3 className="font-semibold text-brand-ink">Approval &amp; Governance History</h3>
        {v.approvalHistory.length === 0 ? (
          <p className="text-xs text-zinc-500">No approval state transitions recorded yet.</p>
        ) : (
          <div className="divide-y divide-border-subtle text-xs">
            {v.approvalHistory.map((h, idx) => (
              <div key={idx} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div>
                  <span className="font-semibold text-brand-ink">
                    {h.fromStatus} → {h.toStatus}
                  </span>
                  {h.reason && <p className="text-zinc-600">Reason: {h.reason}</p>}
                </div>
                <span className="font-mono text-[11px] text-zinc-500">
                  Admin #{h.adminId.slice(-6)} • {new Date(h.decidedAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Approval Confirmation Modal */}
      <Modal
        open={Boolean(approvalModalStatus)}
        onClose={() => setApprovalModalStatus(null)}
        title={`Confirm Status Change → ${approvalModalStatus ?? ''}`}
        description="Enforces atomic state validation and immutable audit trail logging."
      >
        <div className="space-y-4">
          <div>
            <label
              htmlFor="approval-reason"
              className="mb-1.5 block text-xs font-semibold text-brand-ink"
            >
              Reason / Audit Note{' '}
              {approvalModalStatus === 'REJECTED' || approvalModalStatus === 'SUSPENDED'
                ? '(Required, min 10 chars)'
                : '(Optional)'}
            </label>
            <textarea
              id="approval-reason"
              rows={3}
              value={approvalReason}
              onChange={(e) => setApprovalReason(e.target.value)}
              className="w-full rounded-xl border border-border-subtle p-2.5 text-sm"
              placeholder="Document governance basis for this decision..."
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setApprovalModalStatus(null)}>
              Cancel
            </Button>
            <Button
              variant={
                approvalModalStatus === 'SUSPENDED' || approvalModalStatus === 'REJECTED'
                  ? 'danger'
                  : 'primary'
              }
              isLoading={approvalMutation.isPending}
              onClick={() => approvalMutation.mutate()}
            >
              Confirm {approvalModalStatus}
            </Button>
          </div>
        </div>
      </Modal>

      {/* KYC Decision Modal */}
      <Modal
        open={Boolean(kycModalDecision)}
        onClose={() => setKycModalDecision(null)}
        title={`Confirm KYC Decision → ${kycModalDecision ?? ''}`}
      >
        <div className="space-y-4">
          <div>
            <label
              htmlFor="kyc-reason"
              className="mb-1.5 block text-xs font-semibold text-brand-ink"
            >
              Review Note{' '}
              {kycModalDecision === 'REJECTED' ? '(Required, min 10 chars)' : '(Optional)'}
            </label>
            <textarea
              id="kyc-reason"
              rows={3}
              value={kycReason}
              onChange={(e) => setKycReason(e.target.value)}
              className="w-full rounded-xl border border-border-subtle p-2.5 text-sm"
              placeholder="Verification note or rejection instructions for vendor resubmission..."
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setKycModalDecision(null)}>
              Cancel
            </Button>
            <Button
              variant={kycModalDecision === 'REJECTED' ? 'danger' : 'secondary'}
              isLoading={kycDecisionMutation.isPending}
              onClick={() => kycDecisionMutation.mutate()}
            >
              Confirm {kycModalDecision}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
