'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useState } from 'react';
import { ApiError, apiFetch } from '../../lib/api';
import {
  ErrorBanner,
  LoadingSkeleton,
  PageHeader,
  StatusBadge
} from '../UiPrimitives';

export function StaffProfileView() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['staff', 'me-profile'],
    queryFn: () =>
      apiFetch<{
        staff: {
          id: string;
          employeeCode: string;
          firstName: string;
          lastName: string;
          phone?: string | null;
          isActive: boolean;
          department: { code: string; name: string };
          user: { email: string; role: string; isActive: boolean };
          provider?: {
            licenseNumber: string;
            specialty: string;
            consultationMinutes: number;
            timezone: string;
          } | null;
        };
      }>('/staff/me/profile')
  });

  const updateMut = useMutation({
    mutationFn: () =>
      apiFetch('/staff/me/profile', {
        method: 'PATCH',
        body: JSON.stringify({ firstName, lastName, phone: phone || undefined })
      }),
    onSuccess: () => {
      setEditing(false);
      setMsg({ type: 'ok', text: 'Staff profile updated successfully.' });
      void qc.invalidateQueries({ queryKey: ['staff', 'me-profile'] });
    },
    onError: (e) => setMsg({ type: 'err', text: e instanceof ApiError ? e.message : 'Failed to update profile.' })
  });

  if (isLoading) return <LoadingSkeleton rows={3} />;
  if (isError || !data) return <ErrorBanner message="Failed to load staff profile." onRetry={() => void refetch()} />;
  const s = data.staff;

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title="My Staff Profile"
        subtitle={`Employee Code: ${s.employeeCode} • ${s.user.role.replace(/_/g, ' ')}`}
        action={
          !editing ? (
            <button
              type="button"
              onClick={() => {
                setFirstName(s.firstName);
                setLastName(s.lastName);
                setPhone(s.phone ?? '');
                setMsg(null);
                setEditing(true);
              }}
              className="mc-btn-primary px-4 py-2 text-sm"
            >
              Edit Profile
            </button>
          ) : null
        }
      />

      {msg && (
        <div
          role={msg.type === 'err' ? 'alert' : 'status'}
          className={`rounded-xl border px-4 py-3 text-sm ${
            msg.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {msg.text}
        </div>
      )}

      {!editing ? (
        <div className="space-y-6">
          <section className="mc-card p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-base font-semibold text-[#0F172A]">Account &amp; Role Information</h2>
              <StatusBadge status={s.isActive && s.user.isActive ? 'ACTIVE' : 'CANCELLED'} />
            </div>
            <div className="mt-4 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <div><p className="text-xs text-[#64748B]">Full Name</p><p className="font-medium">{s.firstName} {s.lastName}</p></div>
              <div><p className="text-xs text-[#64748B]">Email</p><p className="font-medium">{s.user.email}</p></div>
              <div><p className="text-xs text-[#64748B]">Phone</p><p className="font-medium">{s.phone || '—'}</p></div>
              <div><p className="text-xs text-[#64748B]">Employee Code</p><p className="font-mono text-xs font-semibold">{s.employeeCode}</p></div>
              <div><p className="text-xs text-[#64748B]">Assigned Role</p><p className="font-medium">{s.user.role.replace(/_/g, ' ')}</p></div>
              <div><p className="text-xs text-[#64748B]">Department</p><p className="font-medium">{s.department.name} ({s.department.code})</p></div>
            </div>
          </section>

          {s.provider && (
            <section className="mc-card p-6">
              <h2 className="font-heading text-base font-semibold text-[#0F172A]">Provider Credentials</h2>
              <div className="mt-4 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
                <div><p className="text-xs text-[#64748B]">Specialization</p><p className="font-medium">{s.provider.specialty}</p></div>
                <div><p className="text-xs text-[#64748B]">License Number</p><p className="font-mono text-xs font-semibold">{s.provider.licenseNumber}</p></div>
                <div><p className="text-xs text-[#64748B]">Slot Duration</p><p className="font-medium">{s.provider.consultationMinutes} min</p></div>
                <div><p className="text-xs text-[#64748B]">Timezone</p><p className="font-medium">{s.provider.timezone}</p></div>
              </div>
            </section>
          )}
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateMut.mutate();
          }}
          className="mc-card space-y-5 p-6"
        >
          <h2 className="font-heading text-base font-semibold text-[#0F172A]">Edit Personal Details</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-[#0F172A]">First Name *</label>
              <input required value={firstName} onChange={(e) => setFirstName(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-[#E2E8F0] px-3 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#0F172A]">Last Name *</label>
              <input required value={lastName} onChange={(e) => setLastName(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-[#E2E8F0] px-3 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#0F172A]">Phone</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-[#E2E8F0] px-3 text-sm" />
            </div>
          </div>
          <p className="text-xs text-[#64748B]">
            Protected fields (Role, Employee Code, Department, and Account Status) can only be changed by a Hospital Administrator.
          </p>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setEditing(false)} className="rounded-xl border border-[#E2E8F0] px-4 py-2 text-sm font-medium text-[#64748B]">
              Cancel
            </button>
            <button type="submit" disabled={updateMut.isPending} className="mc-btn-primary px-5 py-2 text-sm">
              {updateMut.isPending ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
