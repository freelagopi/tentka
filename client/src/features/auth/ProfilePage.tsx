import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { LogOut, MapPin, Shield, Trash2, UserCheck } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { extractApiErrorMessage } from '@/lib/axios';
import { useAuthStore } from '@/stores/useAuthStore';
import { useToastStore } from '@/stores/useToastStore';
import {
  addAddressRequest,
  deleteAddressRequest,
  logoutRequest,
  updateProfileRequest,
} from './authApi';
import { addAddressFormSchema, updateProfileFormSchema } from './authSchemas';

type UpdateProfileValues = z.infer<typeof updateProfileFormSchema>;
type AddAddressValues = z.infer<typeof addAddressFormSchema>;

export function ProfilePage() {
  const { user, vendor } = useAuthStore();
  const pushToast = useToastStore((s) => s.pushToast);
  const navigate = useNavigate();

  const profileForm = useForm<UpdateProfileValues>({
    resolver: zodResolver(updateProfileFormSchema),
    values: {
      fullName: user?.fullName || '',
      phone: user?.phone || '',
    },
  });

  const addressForm = useForm<AddAddressValues>({
    resolver: zodResolver(addAddressFormSchema),
    defaultValues: {
      label: '',
      line1: '',
      city: '',
      state: '',
      pincode: '',
    },
  });

  const updateMutation = useMutation({
    mutationFn: updateProfileRequest,
    onSuccess: () => {
      pushToast({ variant: 'success', title: 'Profile updated successfully' });
    },
  });

  const addAddressMutation = useMutation({
    mutationFn: addAddressRequest,
    onSuccess: () => {
      addressForm.reset();
      pushToast({ variant: 'success', title: 'Venue address saved' });
    },
  });

  const deleteAddressMutation = useMutation({
    mutationFn: deleteAddressRequest,
    onSuccess: () => {
      pushToast({ variant: 'info', title: 'Address removed' });
    },
  });

  const handleLogout = async () => {
    await logoutRequest();
    pushToast({ variant: 'info', title: 'Signed out cleanly' });
    navigate('/login', { replace: true });
  };

  if (!user) return null;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-brand-ink">Account Profile &amp; Security</h1>
          <p className="text-sm text-zinc-500">
            Manage your TentKart identity, saved event venues, and active session.
          </p>
        </div>
        <Button variant="outline" onClick={handleLogout}>
          <LogOut className="h-4 w-4" />
          Sign Out
        </Button>
      </div>

      {/* Role & Status Card */}
      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-primary-soft text-brand-primary">
            <UserCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="font-semibold text-brand-ink">{user.fullName}</p>
            <p className="text-xs text-zinc-500">{user.email}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="teal">
            <Shield className="h-3 w-3" />
            Role: {user.role}
          </Badge>
          {vendor && (
            <Badge tone={vendor.approvalStatus === 'APPROVED' ? 'success' : 'warning'}>
              Shop: {vendor.businessName} ({vendor.approvalStatus})
            </Badge>
          )}
        </div>
      </Card>

      {/* Edit Profile */}
      <Card>
        <h2 className="text-lg font-semibold text-brand-ink">Personal Details</h2>
        {updateMutation.isError && (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
          >
            {extractApiErrorMessage(updateMutation.error)}
          </div>
        )}
        <form
          onSubmit={profileForm.handleSubmit((vals) => updateMutation.mutate(vals))}
          className="mt-4 grid gap-4 sm:grid-cols-2"
        >
          <Input
            label="Full Name"
            error={profileForm.formState.errors.fullName?.message}
            {...profileForm.register('fullName')}
          />
          <Input
            label="10-Digit Mobile Number"
            error={profileForm.formState.errors.phone?.message}
            {...profileForm.register('phone')}
          />
          <div className="sm:col-span-2 flex justify-end">
            <Button type="submit" isLoading={updateMutation.isPending}>
              Save Profile Changes
            </Button>
          </div>
        </form>
      </Card>

      {/* Customer Saved Addresses */}
      {user.role === 'CUSTOMER' && (
        <Card className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-brand-ink">
              Saved Event &amp; Delivery Addresses
            </h2>
            <p className="text-xs text-zinc-500">
              Owned strictly by your customer account; private to your bookings.
            </p>
          </div>

          {user.addresses && user.addresses.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {user.addresses.map((addr) => (
                <div
                  key={addr._id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-border-subtle bg-surface-canvas p-3.5"
                >
                  <div className="space-y-1 text-xs">
                    <div className="flex items-center gap-1.5 font-semibold text-brand-ink">
                      <MapPin className="h-3.5 w-3.5 text-brand-primary" />
                      {addr.label}
                    </div>
                    <p className="text-zinc-600">{addr.line1}</p>
                    <p className="text-zinc-500">
                      {addr.city}, {addr.state} – {addr.pincode}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete ${addr.label}`}
                    onClick={() => deleteAddressMutation.mutate(addr._id)}
                    className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No saved event addresses yet"
              description="Save wedding venues, apartments, or corporate campuses for quick checkout."
            />
          )}

          <form
            onSubmit={addressForm.handleSubmit((vals) => addAddressMutation.mutate(vals))}
            className="grid gap-3 border-t border-border-subtle pt-4 sm:grid-cols-2"
          >
            <Input
              label="Address Label"
              placeholder="e.g., Palace Grounds / Home"
              error={addressForm.formState.errors.label?.message}
              {...addressForm.register('label')}
            />
            <Input
              label="6-Digit PIN Code"
              placeholder="560001"
              error={addressForm.formState.errors.pincode?.message}
              {...addressForm.register('pincode')}
            />
            <div className="sm:col-span-2">
              <Input
                label="Street / Venue Line"
                placeholder="12th Main Road, Indiranagar"
                error={addressForm.formState.errors.line1?.message}
                {...addressForm.register('line1')}
              />
            </div>
            <Input
              label="City"
              placeholder="Bengaluru"
              error={addressForm.formState.errors.city?.message}
              {...addressForm.register('city')}
            />
            <Input
              label="State"
              placeholder="Karnataka"
              error={addressForm.formState.errors.state?.message}
              {...addressForm.register('state')}
            />
            <div className="sm:col-span-2 flex justify-end">
              <Button type="submit" variant="outline" isLoading={addAddressMutation.isPending}>
                Add Saved Address
              </Button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
