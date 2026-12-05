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
  const [msg, setMsg] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'depts-list'],
    queryFn: () => apiFetch<{ items: Array<{ id: string; code: string; name: string; timezone: string; isActive: boolean }> }>('/departments?limit=50')
  });

  const createMut = useMutation({
    mutationFn: () => apiFetch('/departments', { method: 'POST', body: JSON.stringify({ code, name, timezone: 'Asia/Kolkata' }) }),
    onSuccess: () => {
      setCode('');
      setName('');
      setMsg('Department created.');
      void qc.invalidateQueries({ queryKey: ['admin'] });
    },
    onError: (e) => setMsg(e instanceof ApiError ? e.message : 'Failed')
  });

  if (isLoading) return <LoadingSkeleton rows={3} />;
  return (
    <div>
      <PageHeader title="Departments" />
      {msg && <p className="mb-4 rounded-lg bg-slate-100 p-3 text-sm">{msg}</p>}
      <div className="mb-6 flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-4">
        <input placeholder="Code (e.g. ORTH)" value={code} onChange={(e) => setCode(e.target.value)} className="rounded border border-slate-300 px-3 py-2 text-sm" />
        <input placeholder="Department Name" value={name} onChange={(e) => setName(e.target.value)} className="flex-1 rounded border border-slate-300 px-3 py-2 text-sm" />
        <button type="button" onClick={() => createMut.mutate()} className="rounded bg-teal-700 px-4 py-2 text-sm font-semibold text-white">
          Add Department
        </button>
      </div>
      <div className="space-y-2">
        {(data?.items ?? []).map((d) => (
          <div key={d.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4">
            <div>
              <p className="font-semibold">{d.name} ({d.code})</p>
              <p className="text-xs text-slate-500">Timezone: {d.timezone}</p>
            </div>
            <StatusBadge status={d.isActive ? 'ACTIVE' : 'CANCELLED'} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdminStaffView() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'staff-list'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          employeeCode: string;
          firstName: string;
          lastName: string;
          isActive: boolean;
          user: { email: string; role: string };
          department: { name: string };
        }>;
      }>('/staff?limit=50')
  });

  const toggleMut = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiFetch(`/staff/${id}`, { method: 'PATCH', body: JSON.stringify({ isActive }) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['admin'] })
  });

  if (isLoading) return <LoadingSkeleton rows={4} />;
  return (
    <div>
      <PageHeader title="Hospital Staff" />
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Department</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(data?.items ?? []).map((s) => (
              <tr key={s.id}>
                <td className="px-4 py-3 font-mono text-xs">{s.employeeCode}</td>
                <td className="px-4 py-3 font-medium">{s.firstName} {s.lastName}</td>
                <td className="px-4 py-3">{s.user.role}</td>
                <td className="px-4 py-3">{s.department.name}</td>
                <td className="px-4 py-3"><StatusBadge status={s.isActive ? 'ACTIVE' : 'CANCELLED'} /></td>
                <td className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleMut.mutate({ id: s.id, isActive: !s.isActive })}
                    className="rounded border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-100"
                  >
                    {s.isActive ? 'Deactivate' : 'Activate'}
                  </button>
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

  if (isLoading) return <LoadingSkeleton rows={3} />;
  return (
    <div>
      <PageHeader title="Care Assignments" />
      <div className="space-y-2">
        {(data?.items ?? []).map((ca) => (
          <div key={ca.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4">
            <div>
              <p className="font-medium">{ca.staff.firstName} {ca.staff.lastName} → {ca.patient.firstName} {ca.patient.lastName} ({ca.patient.mrn})</p>
              <p className="text-xs text-slate-500">{ca.role}</p>
            </div>
            <StatusBadge status={ca.isActive ? 'ACTIVE' : 'CANCELLED'} />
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
