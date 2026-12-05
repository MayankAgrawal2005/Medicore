'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useState } from 'react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ApiError, apiFetch } from '../../lib/api';
import {
  LoadingSkeleton,
  MetricCard,
  PageHeader,
  StatusBadge
} from '../UiPrimitives';

export function AdminOverview() {
  const depts = useQuery({
    queryKey: ['admin', 'depts'],
    queryFn: () => apiFetch<{ pagination: { total: number } }>('/departments?limit=1')
  });
  const staff = useQuery({
    queryKey: ['admin', 'staff'],
    queryFn: () => apiFetch<{ pagination: { total: number } }>('/staff?limit=1')
  });
  const providers = useQuery({
    queryKey: ['admin', 'providers'],
    queryFn: () => apiFetch<{ pagination: { total: number } }>('/providers?limit=1')
  });
  const audits = useQuery({
    queryKey: ['admin', 'audits-summary'],
    queryFn: () => apiFetch<{ items: Array<{ outcome: string }>; pagination: { total: number } }>('/audit-logs?limit=50')
  });

  const allowCount = (audits.data?.items ?? []).filter((a) => a.outcome === 'ALLOW').length;
  const denyCount = (audits.data?.items ?? []).filter((a) => a.outcome === 'DENY').length;
  const chartData = [
    { name: 'ALLOW', count: allowCount },
    { name: 'DENY', count: denyCount }
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hospital Administration"
        subtitle="Operational configuration and audit governance (clinical summaries restricted)."
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard label="Departments" value={depts.data?.pagination.total ?? 0} />
        <MetricCard label="Staff Members" value={staff.data?.pagination.total ?? 0} />
        <MetricCard label="Providers" value={providers.data?.pagination.total ?? 0} />
        <MetricCard label="Audit Events" value={audits.data?.pagination.total ?? 0} />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">Recent Audit Outcomes</h2>
        <div className="h-48 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <XAxis dataKey="name" />
              <YAxis allowDecimals={false} />
              <Tooltip />
              <Bar dataKey="count" fill="#0f766e" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

export function AdminDepartmentsView() {
  const qc = useQueryClient();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editTz, setEditTz] = useState('Asia/Kolkata');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'depts-list'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          code: string;
          name: string;
          description?: string | null;
          timezone: string;
          isActive: boolean;
        }>;
      }>('/departments?limit=50')
  });

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/departments', {
        method: 'POST',
        body: JSON.stringify({ code, name, description: description || undefined, timezone })
      }),
    onSuccess: () => {
      setCode('');
      setName('');
      setDescription('');
      setMsg({ type: 'ok', text: 'Department created successfully.' });
      void qc.invalidateQueries({ queryKey: ['admin'] });
    },
    onError: (e) => setMsg({ type: 'err', text: e instanceof ApiError ? e.message : 'Failed to create department.' })
  });

  const updateMut = useMutation({
    mutationFn: (payload: { id: string; name?: string; description?: string; timezone?: string; isActive?: boolean }) =>
      apiFetch(`/departments/${payload.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: payload.name,
          description: payload.description,
          timezone: payload.timezone,
          isActive: payload.isActive
        })
      }),
    onSuccess: () => {
      setEditingId(null);
      setMsg({ type: 'ok', text: 'Department updated successfully.' });
      void qc.invalidateQueries({ queryKey: ['admin'] });
    },
    onError: (e) => setMsg({ type: 'err', text: e instanceof ApiError ? e.message : 'Failed to update department.' })
  });

  if (isLoading) return <LoadingSkeleton rows={3} />;
  return (
    <div className="space-y-6">
      <PageHeader title="Departments" subtitle="Manage hospital departments and scheduling timezones." />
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

      <form
        onSubmit={(e) => {
          e.preventDefault();
          createMut.mutate();
        }}
        className="mc-card grid gap-3 p-5 sm:grid-cols-12"
      >
        <input
          required
          placeholder="Code (e.g. ORTH)"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="h-10 rounded-xl border border-[#E2E8F0] px-3 text-sm sm:col-span-2"
        />
        <input
          required
          placeholder="Department Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="h-10 rounded-xl border border-[#E2E8F0] px-3 text-sm sm:col-span-3"
        />
        <input
          placeholder="Description (optional)"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="h-10 rounded-xl border border-[#E2E8F0] px-3 text-sm sm:col-span-3"
        />
        <input
          placeholder="Timezone"
          value={timezone}
          onChange={(e) => setTimezone(e.target.value)}
          className="h-10 rounded-xl border border-[#E2E8F0] px-3 text-sm sm:col-span-2"
        />
        <button type="submit" disabled={createMut.isPending} className="mc-btn-primary h-10 px-4 text-sm sm:col-span-2">
          {createMut.isPending ? 'Adding...' : 'Add Department'}
        </button>
      </form>

      <div className="space-y-3">
        {(data?.items ?? []).map((d) => (
          <div key={d.id} className="mc-card p-4">
            {editingId === d.id ? (
              <div className="grid gap-3 sm:grid-cols-12 sm:items-center">
                <input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="h-10 rounded-xl border border-[#E2E8F0] px-3 text-sm sm:col-span-4"
                />
                <input
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  placeholder="Description"
                  className="h-10 rounded-xl border border-[#E2E8F0] px-3 text-sm sm:col-span-4"
                />
                <input
                  value={editTz}
                  onChange={(e) => setEditTz(e.target.value)}
                  className="h-10 rounded-xl border border-[#E2E8F0] px-3 text-sm sm:col-span-2"
                />
                <div className="flex gap-2 sm:col-span-2 sm:justify-end">
                  <button
                    type="button"
                    onClick={() => updateMut.mutate({ id: d.id, name: editName, description: editDesc, timezone: editTz })}
                    className="rounded-xl bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="rounded-xl border border-[#E2E8F0] px-3 py-1.5 text-xs font-medium text-[#64748B]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="font-heading font-semibold text-[#0F172A]">
                    {d.name} <span className="font-mono text-xs text-[#64748B]">({d.code})</span>
                  </p>
                  {d.description && <p className="mt-0.5 text-xs text-[#64748B]">{d.description}</p>}
                  <p className="mt-0.5 text-xs text-[#64748B]">Timezone: {d.timezone}</p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={d.isActive ? 'ACTIVE' : 'CANCELLED'} />
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(d.id);
                      setEditName(d.name);
                      setEditDesc(d.description ?? '');
                      setEditTz(d.timezone);
                    }}
                    className="rounded-xl border border-[#E2E8F0] px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-slate-50"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => updateMut.mutate({ id: d.id, isActive: !d.isActive })}
                    className="rounded-xl border border-[#E2E8F0] px-3 py-1.5 text-xs font-medium text-[#64748B] hover:bg-slate-50"
                  >
                    {d.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

const STAFF_ROLES = ['DOCTOR', 'NURSE', 'RECEPTIONIST', 'LAB_TECHNICIAN', 'BILLING_OFFICER', 'HOSPITAL_ADMIN'] as const;

export function AdminStaffView() {
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Create form state
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [employeeCode, setEmployeeCode] = useState('');
  const [role, setRole] = useState<string>('DOCTOR');
  const [departmentId, setDepartmentId] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [consultationMinutes, setConsultationMinutes] = useState('30');

  // Edit staff state
  const [editingStaff, setEditingStaff] = useState<{
    id: string;
    firstName: string;
    lastName: string;
    phone: string;
    departmentId: string;
    role: string;
  } | null>(null);

  const depts = useQuery({
    queryKey: ['admin', 'depts-list'],
    queryFn: () => apiFetch<{ items: Array<{ id: string; code: string; name: string; isActive: boolean }> }>('/departments?limit=100')
  });

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'staff-list', search, roleFilter, deptFilter],
    queryFn: () => {
      const params = new URLSearchParams({ limit: '100' });
      if (search.trim()) params.set('search', search.trim());
      if (roleFilter) params.set('role', roleFilter);
      if (deptFilter) params.set('departmentId', deptFilter);
      return apiFetch<{
        items: Array<{
          id: string;
          employeeCode: string;
          firstName: string;
          lastName: string;
          phone?: string | null;
          inviteStatus?: string;
          isActive: boolean;
          departmentId: string;
          user: { email: string; role: string };
          department: { id: string; name: string };
          provider?: { licenseNumber: string; specialty: string } | null;
        }>;
      }>(`/staff?${params.toString()}`);
    }
  });

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch<{ emailDelivered?: boolean; deliveryUncertain?: boolean; warning?: string }>('/staff', {
        method: 'POST',
        body: JSON.stringify({
          firstName,
          lastName,
          email,
          phone: phone || undefined,
          employeeCode,
          role,
          departmentId,
          ...(role === 'DOCTOR'
            ? {
                licenseNumber,
                specialty,
                consultationMinutes: Number(consultationMinutes) || 30
              }
            : {})
        })
      }),
    onSuccess: (res) => {
      setShowCreate(false);
      setFirstName('');
      setLastName('');
      setEmail('');
      setPhone('');
      setEmployeeCode('');
      setLicenseNumber('');
      setSpecialty('');
      setMsg({
        type: res.deliveryUncertain || !res.emailDelivered ? 'err' : 'ok',
        text: res.deliveryUncertain
          ? (res.warning ?? 'Staff account is pending, but email delivery status is uncertain. Use Resend Invite.')
          : res.emailDelivered
          ? 'Staff account created and activation email sent to inbox.'
          : 'Staff account created, but activation email delivery failed. Use Resend Invite.'
      });
      void qc.invalidateQueries({ queryKey: ['admin'] });
    },
    onError: (e) => {
      setMsg({ type: 'err', text: e instanceof ApiError ? e.message : 'Failed to create staff.' });
      void qc.invalidateQueries({ queryKey: ['admin'] });
    }
  });

  const updateMut = useMutation({
    mutationFn: (payload: {
      id: string;
      isActive?: boolean;
      firstName?: string;
      lastName?: string;
      phone?: string;
      departmentId?: string;
      role?: string;
    }) =>
      apiFetch(`/staff/${payload.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          isActive: payload.isActive,
          firstName: payload.firstName,
          lastName: payload.lastName,
          phone: payload.phone,
          departmentId: payload.departmentId,
          role: payload.role
        })
      }),
    onSuccess: () => {
      setEditingStaff(null);
      setMsg({ type: 'ok', text: 'Staff account updated.' });
      void qc.invalidateQueries({ queryKey: ['admin'] });
    },
    onError: (e) => setMsg({ type: 'err', text: e instanceof ApiError ? e.message : 'Update failed.' })
  });

  const resendMut = useMutation({
    mutationFn: (staffId: string) =>
      apiFetch<{ emailDelivered: boolean; deliveryUncertain?: boolean; warning?: string }>(
        `/staff/${staffId}/resend-invite`,
        { method: 'POST', body: '{}' }
      ),
    onSuccess: (res) => {
      setMsg({
        type: res.emailDelivered ? 'ok' : 'err',
        text: res.deliveryUncertain
          ? (res.warning ?? 'Email delivery status is uncertain. Account remains pending.')
          : res.emailDelivered
          ? 'Activation email resent successfully.'
          : 'Email delivery failed. Check SMTP/Mailpit configuration.'
      });
      void qc.invalidateQueries({ queryKey: ['admin'] });
    },
    onError: (e) => setMsg({ type: 'err', text: e instanceof ApiError ? e.message : 'Failed to resend invite.' })
  });

  if (isLoading) return <LoadingSkeleton rows={4} />;
  return (
    <div className="space-y-6">
      <PageHeader
        title="Hospital Staff"
        subtitle="Create staff accounts, send activation invitations, and manage roles."
        action={
          <button
            type="button"
            onClick={() => {
              if (!departmentId && depts.data?.items[0]) setDepartmentId(depts.data.items[0].id);
              setShowCreate((v) => !v);
            }}
            className="mc-btn-primary px-4 py-2.5 text-sm"
          >
            {showCreate ? 'Close Form' : '+ Add Staff'}
          </button>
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

      {showCreate && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMut.mutate();
          }}
          className="mc-card space-y-4 p-6"
        >
          <h2 className="font-heading text-lg font-semibold text-[#0F172A]">Create New Staff Member</h2>
          <p className="text-xs text-[#64748B]">
            An account activation link will be emailed so the staff member can set their own password.
          </p>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-[#0F172A]">First Name *</label>
              <input required value={firstName} onChange={(e) => setFirstName(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-[#E2E8F0] px-3 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#0F172A]">Last Name *</label>
              <input required value={lastName} onChange={(e) => setLastName(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-[#E2E8F0] px-3 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#0F172A]">Email Address *</label>
              <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="staff@medicore.example" className="mt-1 h-10 w-full rounded-xl border border-[#E2E8F0] px-3 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#0F172A]">Employee Code *</label>
              <input required value={employeeCode} onChange={(e) => setEmployeeCode(e.target.value)} placeholder="EMP-101" className="mt-1 h-10 w-full rounded-xl border border-[#E2E8F0] px-3 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#0F172A]">Phone</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="9000011111" className="mt-1 h-10 w-full rounded-xl border border-[#E2E8F0] px-3 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#0F172A]">Staff Role *</label>
              <select value={role} onChange={(e) => setRole(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-[#E2E8F0] px-3 text-sm">
                {STAFF_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#0F172A]">Department *</label>
              <select required value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-[#E2E8F0] px-3 text-sm">
                <option value="">Select department...</option>
                {(depts.data?.items ?? []).filter((d) => d.isActive).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.code})
                  </option>
                ))}
              </select>
            </div>

            {role === 'DOCTOR' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-[#0F172A]">Medical License Number *</label>
                  <input required value={licenseNumber} onChange={(e) => setLicenseNumber(e.target.value)} placeholder="LIC-IND-9001" className="mt-1 h-10 w-full rounded-xl border border-[#E2E8F0] px-3 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0F172A]">Specialization *</label>
                  <input required value={specialty} onChange={(e) => setSpecialty(e.target.value)} placeholder="Cardiology" className="mt-1 h-10 w-full rounded-xl border border-[#E2E8F0] px-3 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0F172A]">Consultation Slot (min)</label>
                  <input type="number" min={10} max={120} value={consultationMinutes} onChange={(e) => setConsultationMinutes(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-[#E2E8F0] px-3 text-sm" />
                </div>
              </>
            )}
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowCreate(false)} className="rounded-xl border border-[#E2E8F0] px-4 py-2 text-sm font-medium text-[#64748B]">
              Cancel
            </button>
            <button type="submit" disabled={createMut.isPending} className="mc-btn-primary px-5 py-2 text-sm">
              {createMut.isPending ? 'Creating & Inviting...' : 'Create Staff & Send Invite'}
            </button>
          </div>
        </form>
      )}

      {editingStaff && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateMut.mutate(editingStaff);
          }}
          className="mc-card space-y-4 border-blue-200 p-6"
        >
          <h2 className="font-heading text-base font-semibold text-[#0F172A]">Edit Staff Member</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <input required value={editingStaff.firstName} onChange={(e) => setEditingStaff({ ...editingStaff, firstName: e.target.value })} placeholder="First Name" className="h-10 rounded-xl border border-[#E2E8F0] px-3 text-sm" />
            <input required value={editingStaff.lastName} onChange={(e) => setEditingStaff({ ...editingStaff, lastName: e.target.value })} placeholder="Last Name" className="h-10 rounded-xl border border-[#E2E8F0] px-3 text-sm" />
            <input value={editingStaff.phone} onChange={(e) => setEditingStaff({ ...editingStaff, phone: e.target.value })} placeholder="Phone" className="h-10 rounded-xl border border-[#E2E8F0] px-3 text-sm" />
            <select value={editingStaff.departmentId} onChange={(e) => setEditingStaff({ ...editingStaff, departmentId: e.target.value })} className="h-10 rounded-xl border border-[#E2E8F0] px-3 text-sm">
              {(depts.data?.items ?? []).map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
            <select value={editingStaff.role} onChange={(e) => setEditingStaff({ ...editingStaff, role: e.target.value })} className="h-10 rounded-xl border border-[#E2E8F0] px-3 text-sm">
              {STAFF_ROLES.map((r) => (
                <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditingStaff(null)} className="rounded-xl border border-[#E2E8F0] px-4 py-2 text-xs font-medium text-[#64748B]">Cancel</button>
            <button type="submit" disabled={updateMut.isPending} className="mc-btn-primary px-4 py-2 text-xs">Save Changes</button>
          </div>
        </form>
      )}

      {/* Search & Filters */}
      <div className="flex flex-wrap gap-3">
        <input
          placeholder="Search name, email, or code..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-10 min-w-[220px] flex-1 rounded-xl border border-[#E2E8F0] px-3 text-sm"
        />
        <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="h-10 rounded-xl border border-[#E2E8F0] px-3 text-sm">
          <option value="">All Roles</option>
          {STAFF_ROLES.map((r) => (
            <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>
          ))}
        </select>
        <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="h-10 rounded-xl border border-[#E2E8F0] px-3 text-sm">
          <option value="">All Departments</option>
          {(depts.data?.items ?? []).map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </select>
      </div>

      <div className="mc-card overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs uppercase text-[#64748B]">
            <tr>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Name &amp; Email</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Department</th>
              <th className="px-4 py-3">Invite</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(data?.items ?? []).map((s) => (
              <tr key={s.id} className="hover:bg-slate-50/70">
                <td className="px-4 py-3 font-mono text-xs">{s.employeeCode}</td>
                <td className="px-4 py-3">
                  <p className="font-medium text-[#0F172A]">{s.firstName} {s.lastName}</p>
                  <p className="text-xs text-[#64748B]">{s.user.email}</p>
                </td>
                <td className="px-4 py-3 text-xs font-medium">{s.user.role.replace(/_/g, ' ')}</td>
                <td className="px-4 py-3 text-xs">{s.department.name}</td>
                <td className="px-4 py-3">
                  <StatusBadge status={s.inviteStatus ?? 'ACTIVE'} />
                </td>
                <td className="px-4 py-3">
                  <StatusBadge
                    status={
                      s.isActive
                        ? 'ACTIVE'
                        : ['PENDING_ACTIVATION', 'PENDING_INVITATION', 'DELIVERY_UNCERTAIN', 'EMAIL_FAILED'].includes(
                            s.inviteStatus ?? ''
                          )
                        ? 'PENDING_ACTIVATION'
                        : 'INACTIVE'
                    }
                  />
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setEditingStaff({
                          id: s.id,
                          firstName: s.firstName,
                          lastName: s.lastName,
                          phone: s.phone ?? '',
                          departmentId: s.departmentId,
                          role: s.user.role
                        })
                      }
                      className="rounded-lg border border-[#E2E8F0] px-2.5 py-1 text-xs font-medium hover:bg-slate-100"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => updateMut.mutate({ id: s.id, isActive: !s.isActive })}
                      className="rounded-lg border border-[#E2E8F0] px-2.5 py-1 text-xs font-medium hover:bg-slate-100"
                    >
                      {s.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                    {s.inviteStatus && s.inviteStatus !== 'ACTIVE' && s.inviteStatus !== 'INACTIVE' && (
                      <button
                        type="button"
                        disabled={resendMut.isPending}
                        onClick={() => resendMut.mutate(s.id)}
                        className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-[#2563EB] hover:bg-blue-100 disabled:opacity-50"
                      >
                        {resendMut.isPending ? 'Sending...' : 'Resend Invite'}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminCareAssignmentsView() {
  const qc = useQueryClient();
  const [patientId, setPatientId] = useState('');
  const [staffId, setStaffId] = useState('');
  const [role, setRole] = useState<'PRIMARY_DOCTOR' | 'CONSULTING_DOCTOR' | 'ASSIGNED_NURSE'>('PRIMARY_DOCTOR');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const options = useQuery({
    queryKey: ['admin', 'care-options'],
    queryFn: () =>
      apiFetch<{
        patients: Array<{ id: string; mrn: string; firstName: string; lastName: string }>;
        staff: Array<{ id: string; employeeCode: string; firstName: string; lastName: string; user: { role: string }; department: { name: string } }>;
      }>('/care-assignments/options')
  });

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'care-assignments'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          role: string;
          isActive: boolean;
          patient: { mrn: string; firstName: string; lastName: string };
          staff: { firstName: string; lastName: string; employeeCode: string };
        }>;
      }>('/care-assignments?limit=50')
  });

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/care-assignments', {
        method: 'POST',
        body: JSON.stringify({ patientId, staffId, role })
      }),
    onSuccess: () => {
      setMsg({ type: 'ok', text: 'Care assignment created.' });
      void qc.invalidateQueries({ queryKey: ['admin', 'care-assignments'] });
    },
    onError: (e) => setMsg({ type: 'err', text: e instanceof ApiError ? e.message : 'Failed to create assignment.' })
  });

  const endMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/care-assignments/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: false })
      }),
    onSuccess: () => {
      setMsg({ type: 'ok', text: 'Care assignment ended.' });
      void qc.invalidateQueries({ queryKey: ['admin', 'care-assignments'] });
    },
    onError: (e) => setMsg({ type: 'err', text: e instanceof ApiError ? e.message : 'Failed to update assignment.' })
  });

  if (isLoading) return <LoadingSkeleton rows={3} />;
  return (
    <div className="space-y-6">
      <PageHeader title="Care Assignments" subtitle="Assign eligible doctors and nurses to registered patients." />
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

      <form
        onSubmit={(e) => {
          e.preventDefault();
          createMut.mutate();
        }}
        className="mc-card grid gap-3 p-5 sm:grid-cols-12"
      >
        <select required value={patientId} onChange={(e) => setPatientId(e.target.value)} className="h-10 rounded-xl border border-[#E2E8F0] px-3 text-sm sm:col-span-4">
          <option value="">Select patient...</option>
          {(options.data?.patients ?? []).map((p) => (
            <option key={p.id} value={p.id}>{p.firstName} {p.lastName} ({p.mrn})</option>
          ))}
        </select>
        <select required value={staffId} onChange={(e) => setStaffId(e.target.value)} className="h-10 rounded-xl border border-[#E2E8F0] px-3 text-sm sm:col-span-4">
          <option value="">Select doctor or nurse...</option>
          {(options.data?.staff ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.firstName} {s.lastName} — {s.user.role} ({s.department.name})
            </option>
          ))}
        </select>
        <select value={role} onChange={(e) => setRole(e.target.value as 'PRIMARY_DOCTOR' | 'CONSULTING_DOCTOR' | 'ASSIGNED_NURSE')} className="h-10 rounded-xl border border-[#E2E8F0] px-3 text-sm sm:col-span-2">
          <option value="PRIMARY_DOCTOR">Primary Doctor</option>
          <option value="CONSULTING_DOCTOR">Consulting Doctor</option>
          <option value="ASSIGNED_NURSE">Assigned Nurse</option>
        </select>
        <button type="submit" disabled={createMut.isPending} className="mc-btn-primary h-10 px-4 text-sm sm:col-span-2">
          Assign
        </button>
      </form>

      <div className="space-y-2.5">
        {(data?.items ?? []).map((ca) => (
          <div key={ca.id} className="mc-card flex flex-wrap items-center justify-between gap-4 p-4">
            <div>
              <p className="font-medium text-[#0F172A]">
                {ca.staff.firstName} {ca.staff.lastName} → {ca.patient.firstName} {ca.patient.lastName}{' '}
                <span className="font-mono text-xs text-[#64748B]">({ca.patient.mrn})</span>
              </p>
              <p className="text-xs text-[#64748B]">{ca.role.replace(/_/g, ' ')}</p>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={ca.isActive ? 'ACTIVE' : 'CANCELLED'} />
              {ca.isActive && (
                <button
                  type="button"
                  onClick={() => endMut.mutate(ca.id)}
                  className="rounded-xl border border-[#E2E8F0] px-3 py-1.5 text-xs font-medium text-[#64748B] hover:border-rose-200 hover:text-[#DC2626]"
                >
                  End Assignment
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdminAuditLogsView() {
  const [outcome, setOutcome] = useState('');
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'audit-logs', outcome],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          action: string;
          resourceType: string;
          outcome: string;
          actorRole: string | null;
          reasonCode: string | null;
          createdAt: string;
        }>;
      }>(`/audit-logs?limit=50${outcome ? `&outcome=${outcome}` : ''}`)
  });

  if (isLoading) return <LoadingSkeleton rows={4} />;
  return (
    <div>
      <PageHeader title="Security Audit Logs" subtitle="Append-only security & clinical access trail." />
      <select value={outcome} onChange={(e) => setOutcome(e.target.value)} className="mb-4 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
        <option value="">All Outcomes</option>
        <option value="ALLOW">ALLOW</option>
        <option value="DENY">DENY</option>
        <option value="ERROR">ERROR</option>
      </select>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Timestamp</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Resource</th>
              <th className="px-4 py-3">Outcome</th>
              <th className="px-4 py-3">Reason</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(data?.items ?? []).map((log) => (
              <tr key={log.id}>
                <td className="px-4 py-2.5">{log.createdAt.slice(0, 19).replace('T', ' ')}</td>
                <td className="px-4 py-2.5 font-medium">{log.action}</td>
                <td className="px-4 py-2.5">{log.actorRole ?? 'ANON'}</td>
                <td className="px-4 py-2.5">{log.resourceType}</td>
                <td className="px-4 py-2.5"><StatusBadge status={log.outcome} /></td>
                <td className="px-4 py-2.5 text-slate-500">{log.reasonCode ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminAnalyticsView() {
  const [departmentId, setDepartmentId] = useState('');
  const depts = useQuery({
    queryKey: ['admin', 'depts-filter'],
    queryFn: () => apiFetch<{ items: Array<{ id: string; name: string }> }>('/departments?limit=50')
  });

  const deptParam = departmentId ? `?departmentId=${departmentId}` : '';

  const utilization = useQuery({
    queryKey: ['admin', 'analytics-util', departmentId],
    retry: false,
    queryFn: () =>
      apiFetch<{
        overall_utilization_rate: number;
        total_booked_minutes: number;
        total_available_minutes: number;
        by_department: Record<string, number>;
      }>(`/analytics/appointment-utilization${deptParam}`)
  });

  const waitTimes = useQuery({
    queryKey: ['admin', 'analytics-wait', departmentId],
    retry: false,
    queryFn: () =>
      apiFetch<{
        valid_observation_count: number;
        excluded_missing_or_invalid_count: number;
        mean_minutes: number | null;
        median_minutes: number | null;
      }>(`/analytics/wait-times${deptParam}`)
  });

  const labTat = useQuery({
    queryKey: ['admin', 'analytics-tat'],
    retry: false,
    queryFn: () =>
      apiFetch<{
        completed_order_count: number;
        pending_order_count: number;
        mean_minutes: number | null;
      }>('/analytics/lab-turnaround')
  });

  const population = useQuery({
    queryKey: ['admin', 'analytics-pop'],
    retry: false,
    queryFn: () =>
      apiFetch<{
        total_synthetic_patients: number;
        total_appointments: number;
        age_groups: Record<string, number>;
        department_appointment_counts: Record<string, number>;
      }>('/analytics/population-summary')
  });

  const deptChartData = Object.entries(utilization.data?.by_department ?? {}).map(([dept, rate]) => ({
    department: dept,
    utilization: rate
  }));

  const serviceError = utilization.isError || waitTimes.isError || labTat.isError || population.isError;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operational Analytics (Educational)"
        subtitle="Aggregated synthetic operational metrics across appointments, wait times, and laboratory turnaround."
      />

      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="analyticsDept" className="text-xs font-medium text-slate-600">
          Department Filter
        </label>
        <select
          id="analyticsDept"
          value={departmentId}
          onChange={(e) => setDepartmentId(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All Departments</option>
          {(depts.data?.items ?? []).map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </div>

      {serviceError ? (
        <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          Analytics service is temporarily unavailable. Core hospital operations remain unaffected.
        </div>
      ) : utilization.isLoading ? (
        <LoadingSkeleton rows={3} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label="Appointment Utilization"
              value={`${utilization.data?.overall_utilization_rate ?? 0}%`}
              hint={`${utilization.data?.total_booked_minutes ?? 0} / ${utilization.data?.total_available_minutes ?? 0} min`}
            />
            <MetricCard
              label="Mean Wait Time"
              value={waitTimes.data?.mean_minutes !== null && waitTimes.data?.mean_minutes !== undefined ? `${waitTimes.data.mean_minutes} min` : '—'}
              hint={`${waitTimes.data?.valid_observation_count ?? 0} valid observations`}
            />
            <MetricCard
              label="Lab Turnaround (Mean)"
              value={labTat.data?.mean_minutes !== null && labTat.data?.mean_minutes !== undefined ? `${labTat.data.mean_minutes} min` : '—'}
              hint={`${labTat.data?.completed_order_count ?? 0} completed, ${labTat.data?.pending_order_count ?? 0} pending`}
            />
            <MetricCard
              label="Synthetic Population"
              value={population.data?.total_synthetic_patients ?? 0}
              hint={`${population.data?.total_appointments ?? 0} total appointments`}
            />
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">
              Provider Capacity Utilization by Department (%)
            </h2>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={deptChartData}>
                  <XAxis dataKey="department" />
                  <YAxis />
                  <Tooltip />
                  <Bar dataKey="utilization" fill="#0f766e" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function AdminIntegrationsView() {
  const qc = useQueryClient();
  const [msg, setMsg] = useState<string | null>(null);

  const events = useQuery({
    queryKey: ['admin', 'integration-events'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          targetSystem: string;
          eventType: string;
          correlationId: string;
          status: string;
          updatedAt: string;
        }>;
      }>('/integrations/events?limit=50')
  });

  const stats = useQuery({
    queryKey: ['admin', 'worker-stats'],
    queryFn: () =>
      apiFetch<{
        outbox: { pending: number; processing: number; published: number; failed: number };
      }>('/integrations/worker-stats')
  });

  const retryMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/integrations/events/${id}/retry`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => {
      setMsg('Integration retry queued (consent will be rechecked before dispatch).');
      void qc.invalidateQueries({ queryKey: ['admin'] });
    },
    onError: (e) => setMsg(e instanceof ApiError ? e.message : 'Retry failed')
  });

  if (events.isLoading) return <LoadingSkeleton rows={3} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Integration Activity"
        subtitle="External healthcare exchange and notification delivery status (no clinical payloads exposed)."
      />
      {msg && <p className="rounded-lg bg-slate-100 p-3 text-sm">{msg}</p>}

      <div className="grid gap-4 sm:grid-cols-4">
        <MetricCard label="Outbox Pending" value={stats.data?.outbox.pending ?? 0} />
        <MetricCard label="Processing" value={stats.data?.outbox.processing ?? 0} />
        <MetricCard label="Published" value={stats.data?.outbox.published ?? 0} />
        <MetricCard label="Failed / Blocked" value={stats.data?.outbox.failed ?? 0} />
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Target</th>
              <th className="px-4 py-3">Event Type</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Updated</th>
              <th className="px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(events.data?.items ?? []).map((evt) => (
              <tr key={evt.id}>
                <td className="px-4 py-2.5 font-medium">{evt.targetSystem}</td>
                <td className="px-4 py-2.5">{evt.eventType}</td>
                <td className="px-4 py-2.5"><StatusBadge status={evt.status} /></td>
                <td className="px-4 py-2.5">{evt.updatedAt.slice(0, 19).replace('T', ' ')}</td>
                <td className="px-4 py-2.5">
                  {(evt.status === 'FAILED' || evt.status === 'BLOCKED_NO_CONSENT') && (
                    <button
                      type="button"
                      onClick={() => retryMut.mutate(evt.id)}
                      className="rounded border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-100"
                    >
                      Retry
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
