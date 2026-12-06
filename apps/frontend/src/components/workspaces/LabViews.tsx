'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import React, { useState } from 'react';
import { ApiError, apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import {
  EmptyState,
  LoadingSkeleton,
  MetricCard,
  PageHeader,
  StatusBadge
} from '../UiPrimitives';

export function LabOverview() {
  const { user } = useAuth();
  const orders = useQuery({
    queryKey: ['lab', 'orders'],
    queryFn: () => apiFetch<{ items: Array<{ status: string }>; pagination: { total: number } }>('/lab-orders?limit=50')
  });

  const pending = (orders.data?.items ?? []).filter((o) => o.status !== 'COMPLETED' && o.status !== 'CANCELLED').length;
  const completed = (orders.data?.items ?? []).filter((o) => o.status === 'COMPLETED').length;

  return (
    <div>
      <PageHeader title={`Lab Technician: ${user?.staff?.firstName ?? ''}`} subtitle="Sample collection, processing, verification, and publication." />
      <div className="grid gap-4 sm:grid-cols-3">
        <MetricCard label="Total Orders" value={orders.data?.pagination.total ?? 0} />
        <MetricCard label="Active / Pending" value={pending} />
        <MetricCard label="Published" value={completed} />
      </div>
    </div>
  );
}

export function LabOrdersView() {
  const qc = useQueryClient();
  const [msg, setMsg] = useState<string | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ['lab', 'orders-list'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          status: string;
          orderedAt?: string;
          assignedToStaffId?: string | null;
          labTest: { code: string; name: string; unit: string; referenceRange: string };
          patient: { mrn: string; firstName: string; lastName: string };
          orderedByProvider?: { department?: { name: string }; staff?: { firstName: string; lastName: string } };
          results: Array<{ id: string; resultValue: string; unit: string; verifiedAt: string | null; publishedAt: string | null }>;
        }>;
      }>('/lab-orders?limit=50')
  });

  const stepMut = useMutation({
    mutationFn: ({ id, step }: { id: string; step: 'claim' | 'collect' | 'start-processing' | 'verify' | 'publish' }) =>
      apiFetch(`/lab-orders/${id}/${step}`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => {
      setMsg('Lab workflow updated.');
      void qc.invalidateQueries({ queryKey: ['lab'] });
    },
    onError: (e) => setMsg(e instanceof ApiError ? e.message : 'Transition failed')
  });

  if (isLoading) return <LoadingSkeleton rows={3} />;

  return (
    <div>
      <PageHeader title="Laboratory Orders" subtitle="Only lab-relevant patient identifiers are shown." />
      {msg && <p className="mb-4 rounded-lg bg-slate-100 p-3 text-sm">{msg}</p>}
      {(data?.items ?? []).length === 0 ? (
        <EmptyState title="No laboratory orders" />
      ) : (
        <div className="space-y-3">
          {data!.items.map((o) => (
            <div key={o.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Link href={`/lab/orders/${o.id}`} className="font-semibold text-teal-700 hover:underline">
                    {o.labTest.name} ({o.labTest.code})
                  </Link>
                  <p className="text-xs text-slate-500">
                    Patient: {o.patient.firstName} {o.patient.lastName} ({o.patient.mrn}) • Order ID: <span className="font-mono">{o.id.slice(0, 8)}</span>
                  </p>
                  {o.orderedByProvider?.staff && (
                    <p className="text-xs text-slate-500">
                      Ordered by: Dr. {o.orderedByProvider.staff.firstName} {o.orderedByProvider.staff.lastName}
                      {o.orderedByProvider.department ? ` (${o.orderedByProvider.department.name})` : ''}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={o.status} />
                  {(o.status === 'ORDERED' || o.status === 'COLLECTED') && !(o as { assignedToStaffId?: string | null }).assignedToStaffId && (
                    <button type="button" disabled={stepMut.isPending} onClick={() => stepMut.mutate({ id: o.id, step: 'claim' })} className="rounded bg-blue-600 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-50">Claim</button>
                  )}
                  {o.status === 'ORDERED' && (
                    <button type="button" disabled={stepMut.isPending} onClick={() => stepMut.mutate({ id: o.id, step: 'collect' })} className="rounded bg-slate-900 px-2.5 py-1 text-xs text-white disabled:opacity-50">Collect</button>
                  )}
                  {o.status === 'COLLECTED' && (
                    <button type="button" onClick={() => stepMut.mutate({ id: o.id, step: 'start-processing' })} className="rounded bg-teal-700 px-2.5 py-1 text-xs text-white">Start Processing</button>
                  )}
                  {o.status === 'IN_PROGRESS' && (
                    <>
                      <Link href={`/lab/orders/${o.id}`} className="rounded border border-slate-300 px-2.5 py-1 text-xs">Enter Result</Link>
                      {o.results.length > 0 && !o.results[0].verifiedAt && (
                        <button type="button" onClick={() => stepMut.mutate({ id: o.id, step: 'verify' })} className="rounded bg-indigo-700 px-2.5 py-1 text-xs text-white">Verify</button>
                      )}
                      {o.results.length > 0 && o.results[0].verifiedAt && !o.results[0].publishedAt && (
                        <button type="button" onClick={() => stepMut.mutate({ id: o.id, step: 'publish' })} className="rounded bg-emerald-700 px-2.5 py-1 text-xs text-white">Publish</button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function LabOrderDetailView({ orderId }: { orderId: string }) {
  const qc = useQueryClient();
  const [val, setVal] = useState('');
  const [unit, setUnit] = useState('');
  const [isAbnormal, setIsAbnormal] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['lab', 'order', orderId],
    queryFn: () =>
      apiFetch<{
        labOrder: {
          id: string;
          status: string;
          orderedAt?: string;
          assignedToStaffId?: string | null;
          labTest: { code: string; name: string; unit: string; referenceRange: string };
          patient: { mrn: string; firstName: string; lastName: string };
          orderedByProvider?: { department?: { name: string }; staff?: { firstName: string; lastName: string } };
          results: Array<{ id: string; resultValue: string; unit: string; verifiedAt: string | null; publishedAt: string | null }>;
        };
      }>(`/lab-orders/${orderId}`)
  });

  const enterMut = useMutation({
    mutationFn: () =>
      apiFetch(`/lab-orders/${orderId}/results`, {
        method: 'POST',
        body: JSON.stringify({
          resultValue: val,
          unit: unit || data!.labOrder.labTest.unit,
          isAbnormal
        })
      }),
    onSuccess: () => {
      setMsg('Result entered.');
      void qc.invalidateQueries({ queryKey: ['lab'] });
    },
    onError: (e) => setMsg(e instanceof ApiError ? e.message : 'Failed to enter result')
  });

  if (isLoading || !data) return <LoadingSkeleton rows={3} />;
  const o = data.labOrder;

  return (
    <div className="max-w-xl">
      <PageHeader title={o.labTest.name} subtitle={`Patient: ${o.patient.firstName} ${o.patient.lastName} (${o.patient.mrn})`} />
      {msg && <p className="mb-4 rounded-lg bg-slate-100 p-3 text-sm">{msg}</p>}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex justify-between text-sm">
          <span>Reference: {o.labTest.referenceRange} {o.labTest.unit}</span>
          <StatusBadge status={o.status} />
        </div>
        {o.status === 'IN_PROGRESS' && (
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <input placeholder="Result value" value={val} onChange={(e) => setVal(e.target.value)} className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            <input placeholder={`Unit (${o.labTest.unit})`} value={unit || o.labTest.unit} onChange={(e) => setUnit(e.target.value)} className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={isAbnormal} onChange={(e) => setIsAbnormal(e.target.checked)} />
              Flag as abnormal
            </label>
            <button type="button" onClick={() => enterMut.mutate()} className="rounded bg-teal-700 px-4 py-2 text-sm font-semibold text-white">
              Submit Synthetic Result
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
