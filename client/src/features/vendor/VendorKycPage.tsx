import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, FileCheck2, Lock, ShieldAlert, Upload } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Skeleton';
import { extractApiErrorMessage } from '@/lib/axios';
import { useToastStore } from '@/stores/useToastStore';
import {
  fetchKycDocSignedUrl,
  fetchVendorKyc,
  submitVendorKycDetails,
  uploadVendorKycDocument,
} from './vendorApi';
import { kycDetailsFormSchema } from './vendorSchemas';

type KycFormValues = z.infer<typeof kycDetailsFormSchema>;

const DOC_TYPES: Array<{ type: 'PAN' | 'GST' | 'BANK_PROOF' | 'SHOP_LICENSE'; label: string }> = [
  { type: 'PAN', label: 'PAN Card Copy' },
  { type: 'GST', label: 'GSTIN Certificate' },
  { type: 'BANK_PROOF', label: 'Cancelled Cheque / Bank Proof' },
  { type: 'SHOP_LICENSE', label: 'Shop / Trade License' },
];

export function VendorKycPage() {
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.pushToast);
  const [uploadingType, setUploadingType] = useState<string | null>(null);
  const [docError, setDocError] = useState<string | null>(null);

  const kycQuery = useQuery({
    queryKey: ['vendor-kyc'],
    queryFn: fetchVendorKyc,
  });

  const form = useForm<KycFormValues>({
    resolver: zodResolver(kycDetailsFormSchema),
    values: kycQuery.data
      ? {
          panNumber: '',
          gstin: kycQuery.data.gstin || '',
          businessRegistrationNumber: kycQuery.data.businessRegistrationNumber || '',
          bankAccountName: kycQuery.data.bankAccountName || '',
          bankAccountNumber: '',
          ifscCode: kycQuery.data.ifscCode || '',
        }
      : undefined,
  });

  const submitDetailsMutation = useMutation({
    mutationFn: submitVendorKycDetails,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['vendor-kyc'] });
      void queryClient.invalidateQueries({ queryKey: ['vendor-dashboard'] });
      pushToast({
        variant: 'success',
        title: 'KYC details encrypted & submitted',
        description: 'Submitted securely for Super Admin verification.',
      });
    },
  });

  const handleUploadDoc = async (
    docType: 'PAN' | 'GST' | 'BANK_PROOF' | 'SHOP_LICENSE',
    file?: File,
  ) => {
    if (!file) return;
    setDocError(null);
    setUploadingType(docType);
    try {
      await uploadVendorKycDocument(docType, file);
      await queryClient.invalidateQueries({ queryKey: ['vendor-kyc'] });
      await queryClient.invalidateQueries({ queryKey: ['vendor-dashboard'] });
      pushToast({
        variant: 'success',
        title: `${docType} uploaded privately`,
        description: 'Stored with Cloudinary authenticated access.',
      });
    } catch (err) {
      const msg = extractApiErrorMessage(err);
      setDocError(msg);
      pushToast({ variant: 'error', title: 'Private KYC upload failed', description: msg });
    } finally {
      setUploadingType(null);
    }
  };

  const handleViewSignedDoc = async (docId: string) => {
    try {
      const { signedUrl } = await fetchKycDocSignedUrl(docId);
      window.open(signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Signed URL generation failed',
        description: extractApiErrorMessage(err),
      });
    }
  };

  if (kycQuery.isLoading) {
    return <Skeleton className="h-72 w-full" />;
  }

  if (kycQuery.isError || !kycQuery.data) {
    return (
      <ErrorState title="Could not load KYC details" onRetry={() => void kycQuery.refetch()} />
    );
  }

  const kyc = kycQuery.data;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-brand-ink">
            Vendor Onboarding &amp; KYC Verification
          </h2>
          <p className="text-xs text-zinc-500">
            Sensitive tax &amp; bank numbers are AES-256-GCM encrypted. Documents use private
            authenticated storage without public URLs.
          </p>
        </div>
        <Badge
          tone={
            kyc.approvalStatus === 'APPROVED'
              ? 'success'
              : kyc.approvalStatus === 'REJECTED' || kyc.approvalStatus === 'SUSPENDED'
                ? 'danger'
                : 'warning'
          }
        >
          {kyc.approvalStatus}
        </Badge>
      </div>

      {kyc.approvalStatus === 'REJECTED' && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-700" />
          <div>
            <p className="font-bold">KYC Application Rejected — Resubmission Required</p>
            <p className="mt-1 text-xs">
              {kyc.rejectionReason ||
                'Please review your registration details and re-upload clear documents.'}
            </p>
          </div>
        </div>
      )}

      {/* Masked Current Snapshot */}
      {(kyc.panMasked || kyc.bankAccountMasked) && (
        <Card className="grid gap-4 bg-surface-canvas p-4 text-xs sm:grid-cols-4">
          <div>
            <p className="text-zinc-500">PAN (Masked)</p>
            <p className="mt-0.5 font-mono font-bold text-brand-ink">{kyc.panMasked || '—'}</p>
          </div>
          <div>
            <p className="text-zinc-500">GSTIN</p>
            <p className="mt-0.5 font-mono font-bold text-brand-ink">
              {kyc.gstin || 'Unregistered'}
            </p>
          </div>
          <div>
            <p className="text-zinc-500">Bank Account (Masked)</p>
            <p className="mt-0.5 font-mono font-bold text-brand-ink">
              {kyc.bankAccountMasked || '—'}
            </p>
          </div>
          <div>
            <p className="text-zinc-500">IFSC Code</p>
            <p className="mt-0.5 font-mono font-bold text-brand-ink">{kyc.ifscCode || '—'}</p>
          </div>
        </Card>
      )}

      {/* Registration & Bank Form */}
      <Card className="space-y-4">
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-brand-secondary" />
          <h3 className="text-base font-bold text-brand-ink">Tax &amp; Settlement Bank Details</h3>
        </div>

        {submitDetailsMutation.isError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"
          >
            {extractApiErrorMessage(submitDetailsMutation.error)}
          </div>
        )}

        <form
          onSubmit={form.handleSubmit((vals) => submitDetailsMutation.mutate(vals))}
          className="grid gap-4 sm:grid-cols-2"
        >
          <Input
            label="PAN Number"
            placeholder="ABCDE1234F"
            error={form.formState.errors.panNumber?.message}
            {...form.register('panNumber')}
          />
          <Input
            label="GSTIN (Optional)"
            placeholder="29ABCDE1234F1Z5"
            error={form.formState.errors.gstin?.message}
            {...form.register('gstin')}
          />
          <Input
            label="Shop / Business Registration No."
            placeholder="Optional municipal / Udyam registration"
            {...form.register('businessRegistrationNumber')}
          />
          <Input
            label="Bank Account Holder Name"
            error={form.formState.errors.bankAccountName?.message}
            {...form.register('bankAccountName')}
          />
          <Input
            label="Bank Account Number"
            type="password"
            placeholder="9–18 digits"
            error={form.formState.errors.bankAccountNumber?.message}
            {...form.register('bankAccountNumber')}
          />
          <Input
            label="IFSC Code"
            placeholder="HDFC0001234"
            error={form.formState.errors.ifscCode?.message}
            {...form.register('ifscCode')}
          />

          <div className="sm:col-span-2 flex justify-end">
            <Button type="submit" isLoading={submitDetailsMutation.isPending}>
              Encrypt &amp; Submit KYC Details
            </Button>
          </div>
        </form>
      </Card>

      {/* Private Document Uploads */}
      <Card className="space-y-4">
        <div>
          <h3 className="text-base font-bold text-brand-ink">Private KYC Document Uploads</h3>
          <p className="text-xs text-zinc-500">
            JPEG, PNG, WEBP, or PDF up to 5 MB. Stored privately via Cloudinary{' '}
            <code>authenticated</code> mode and viewed only via 60-second signed URLs.
          </p>
        </div>

        {docError && (
          <div
            role="alert"
            className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-950"
          >
            {docError}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          {DOC_TYPES.map((dt) => {
            const uploaded = kyc.documents.find((d) => d.docType === dt.type);
            return (
              <div
                key={dt.type}
                className="flex flex-col justify-between gap-3 rounded-xl border border-border-subtle bg-surface-canvas p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-brand-ink">{dt.label}</p>
                    {uploaded ? (
                      <p className="mt-0.5 text-xs text-emerald-800 flex items-center gap-1">
                        <FileCheck2 className="h-3.5 w-3.5" />
                        {uploaded.originalFilename} ({Math.round(uploaded.sizeBytes / 1024)} KB)
                      </p>
                    ) : (
                      <p className="mt-0.5 text-xs text-zinc-500">Not uploaded yet</p>
                    )}
                  </div>
                  {uploaded && (
                    <Badge tone={uploaded.verified ? 'success' : 'neutral'}>
                      {uploaded.verified ? 'Verified' : 'Private'}
                    </Badge>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-white px-3 py-1.5 text-xs font-medium text-brand-ink hover:bg-zinc-50 cursor-pointer">
                    <Upload className="h-3.5 w-3.5 text-brand-primary" />
                    {uploadingType === dt.type
                      ? 'Uploading…'
                      : uploaded
                        ? 'Replace File'
                        : 'Upload File'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      className="hidden"
                      onChange={(e) => void handleUploadDoc(dt.type, e.target.files?.[0])}
                    />
                  </label>

                  {uploaded && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => void handleViewSignedDoc(uploaded._id)}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      View (60s Signed URL)
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
