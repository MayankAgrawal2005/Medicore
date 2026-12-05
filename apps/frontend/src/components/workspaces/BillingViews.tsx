'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import React, { useState } from 'react';
import { ApiError, apiFetch } from '../../lib/api';
import {
  EmptyState,
  formatMinorCurrency,
  LoadingSkeleton,
  MetricCard,
  PageHeader,
  StatusBadge
} from '../UiPrimitives';

export function BillingOverview() {
  const invoices = useQuery({
    queryKey: ['billing', 'invoices'],
    queryFn: () =>
      apiFetch<{ items: Array<{ status: string; totalCents: number; paidCents: number; currency: string }> }>('/invoices?limit=50')
  });

  const items = invoices.data?.items ?? [];
  const totalBilled = items.reduce((s, i) => s + i.totalCents, 0);
  const totalCollected = items.reduce((s, i) => s + i.paidCents, 0);

  return (
    <div>
      <PageHeader
        title="Simulated Billing Operations"
        subtitle="Educational simulation only — integer minor currency units (INR)."
        action={
          <Link href="/billing/invoices/new" className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white">
            Create Synthetic Invoice
          </Link>
        }
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <MetricCard label="Invoices" value={items.length} />
        <MetricCard label="Total Billed (Simulated)" value={formatMinorCurrency(totalBilled, 'INR')} />
        <MetricCard label="Simulated Collected" value={formatMinorCurrency(totalCollected, 'INR')} />
      </div>
    </div>
  );
}

export function BillingPatientsView() {
  const { data, isLoading } = useQuery({
    queryKey: ['billing', 'patients'],
    queryFn: () => apiFetch<{ items: Array<{ id: string; mrn: string; firstName: string; lastName: string }> }>('/patients?limit=50')
  });
  if (isLoading) return <LoadingSkeleton rows={3} />;
  return (
    <div>
      <PageHeader title="Billing Patient Directory" subtitle="Permitted demographic identifiers only." />
      <div className="grid gap-3 sm:grid-cols-2">
        {(data?.items ?? []).map((p) => (
          <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="font-semibold">{p.firstName} {p.lastName}</p>
            <p className="text-xs text-slate-500">MRN: {p.mrn}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function BillingInvoicesView() {
  const { data, isLoading } = useQuery({
    queryKey: ['billing', 'invoices-list'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          invoiceNumber: string;
          status: string;
          currency: string;
          totalCents: number;
          balanceCents: number;
          patient: { firstName: string; lastName: string; mrn: string };
        }>;
      }>('/invoices?limit=50')
  });

  if (isLoading) return <LoadingSkeleton rows={3} />;
  return (
    <div>
      <PageHeader
        title="Synthetic Invoices"
        action={
          <Link href="/billing/invoices/new" className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white">
            New Invoice
          </Link>
        }
      />
      {(data?.items ?? []).length === 0 ? (
        <EmptyState title="No invoices" />
      ) : (
        <div className="space-y-3">
          {data!.items.map((inv) => (
            <div key={inv.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4">
              <div>
                <Link href={`/billing/invoices/${inv.id}`} className="font-semibold text-teal-700 hover:underline">
                  {inv.invoiceNumber}
                </Link>
                <p className="text-xs text-slate-500">
                  {inv.patient.firstName} {inv.patient.lastName} ({inv.patient.mrn}) • Balance: {formatMinorCurrency(inv.balanceCents, inv.currency)}
                </p>
              </div>
              <StatusBadge status={inv.status} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function BillingNewInvoiceView() {
  const qc = useQueryClient();
  const [patientId, setPatientId] = useState('');
  const [desc, setDesc] = useState('Synthetic Consultation Fee');
  const [amountRupees, setAmountRupees] = useState('500');
  const [msg, setMsg] = useState<string | null>(null);

  const patients = useQuery({
    queryKey: ['billing', 'pat-select'],
    queryFn: () => apiFetch<{ items: Array<{ id: string; mrn: string; firstName: string; lastName: string }> }>('/patients?limit=50')
  });
  const billableVisits = useQuery({
    queryKey: ['billing', 'billable-visits'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          patientId: string;
          chiefComplaint: string;
          endedAt: string | null;
          patient: { id: string; mrn: string; firstName: string; lastName: string };
          provider: { specialty: string; staff: { firstName: string; lastName: string } };
          labOrders: Array<{ id: string; labTest: { name: string; priceCents: number } }>;
        }>;
      }>('/invoices/billable-visits')
  });

  const activePat = patientId || patients.data?.items[0]?.id || '';

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/invoices', {
        method: 'POST',
        body: JSON.stringify({
          patientId: activePat,
          currency: 'INR',
          items: [{ description: desc, quantity: 1, unitPriceCents: Math.round(Number(amountRupees) * 100) }]
        })
      }),
    onSuccess: () => {
      setMsg('Draft synthetic invoice created.');
      void qc.invalidateQueries({ queryKey: ['billing'] });
    },
    onError: (e) => setMsg(e instanceof ApiError ? e.message : 'Failed')
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Create Synthetic Invoice (INR)" subtitle="Select a completed consultation or enter billable charges manually." />
      {msg && <p className="rounded-lg bg-slate-100 p-3 text-sm">{msg}</p>}
      {(billableVisits.data?.items ?? []).length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="mb-3 text-sm font-semibold text-slate-800">Completed Consultations Ready for Billing</h3>
          <div className="space-y-2">
            {billableVisits.data!.items.slice(0, 6).map((v) => {
              const labTotalRupees = v.labOrders.reduce((sum, l) => sum + l.labTest.priceCents, 0) / 100;
              return (
                <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                  <div>
                    <span className="font-semibold">{v.patient.firstName} {v.patient.lastName} ({v.patient.mrn})</span>
                    <span className="text-slate-500"> • Dr. {v.provider.staff.firstName} {v.provider.staff.lastName} • {v.chiefComplaint}</span>
                    {v.labOrders.length > 0 && <span className="text-teal-700"> • {v.labOrders.length} lab order(s) (₹{labTotalRupees.toFixed(2)})</span>}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPatientId(v.patientId);
                      setDesc(`Consultation: ${v.chiefComplaint}${v.labOrders.length > 0 ? ` + ${v.labOrders.map((l) => l.labTest.name).join(', ')}` : ''}`);
                      if (labTotalRupees > 0) setAmountRupees(String(labTotalRupees));
                    }}
                    className="rounded bg-blue-600 px-2.5 py-1 font-medium text-white hover:bg-blue-700"
                  >
                    Use Visit
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <div className="max-w-lg space-y-4 rounded-xl border border-slate-200 bg-white p-6">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">Patient</label>
          <select value={activePat} onChange={(e) => setPatientId(e.target.value)} className="w-full rounded border border-slate-300 px-3 py-2 text-sm">
            {(patients.data?.items ?? []).map((p) => (
              <option key={p.id} value={p.id}>{p.firstName} {p.lastName} ({p.mrn})</option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">Service Description</label>
          <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="e.g., Cardiology Consultation & Lab Panel" className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">Amount (INR)</label>
          <input type="number" min="1" value={amountRupees} onChange={(e) => setAmountRupees(e.target.value)} placeholder="Enter amount in INR" className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <button type="button" disabled={createMut.isPending || !activePat} onClick={() => createMut.mutate()} className="rounded bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {createMut.isPending ? 'Creating...' : 'Create Draft Invoice'}
        </button>
      </div>
    </div>
  );
}

export function BillingInvoiceDetailView({ invoiceId }: { invoiceId: string }) {
  const qc = useQueryClient();
  const [amountRupees, setAmountRupees] = useState('100');
  const [method, setMethod] = useState<'SIMULATED_CARD' | 'SIMULATED_CASH' | 'SIMULATED_UPI'>('SIMULATED_CARD');
  const [msg, setMsg] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['billing', 'invoice', invoiceId],
    queryFn: () =>
      apiFetch<{
        invoice: {
          id: string;
          invoiceNumber: string;
          status: string;
          currency: string;
          totalCents: number;
          paidCents: number;
          balanceCents: number;
          payments: Array<{ id: string; amountCents: number; method: string; reference: string }>;
        };
      }>(`/invoices/${invoiceId}`)
  });

  const issueMut = useMutation({
    mutationFn: () => apiFetch(`/invoices/${invoiceId}/issue`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['billing'] })
  });

  const payMut = useMutation({
    mutationFn: () =>
      apiFetch(`/invoices/${invoiceId}/payments`, {
        method: 'POST',
        headers: { 'Idempotency-Key': `sim-${invoiceId}-${Date.now()}` },
        body: JSON.stringify({ amountCents: Math.round(Number(amountRupees) * 100), method })
      }),
    onSuccess: () => {
      setMsg('Simulated payment recorded.');
      void qc.invalidateQueries({ queryKey: ['billing'] });
    },
    onError: (e) => setMsg(e instanceof ApiError ? e.message : 'Payment failed')
  });

  if (isLoading || !data) return <LoadingSkeleton rows={3} />;
  const inv = data.invoice;

  return (
    <div className="max-w-xl space-y-4">
      <PageHeader title={inv.invoiceNumber} subtitle="Simulated Billing Record" />
      {msg && <p className="rounded-lg bg-slate-100 p-3 text-sm">{msg}</p>}
      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
        <div className="flex justify-between">
          <span>Total: <strong>{formatMinorCurrency(inv.totalCents, inv.currency)}</strong></span>
          <StatusBadge status={inv.status} />
        </div>
        <p className="text-sm text-slate-600">
          Paid: {formatMinorCurrency(inv.paidCents, inv.currency)} • Remaining Balance: {formatMinorCurrency(inv.balanceCents, inv.currency)}
        </p>

        {inv.status === 'DRAFT' && (
          <button type="button" onClick={() => issueMut.mutate()} className="rounded bg-blue-700 px-4 py-2 text-sm font-semibold text-white">
            Issue Invoice
          </button>
        )}

        {(inv.status === 'ISSUED' || inv.status === 'PARTIALLY_PAID') && (
          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            <input type="number" min="1" value={amountRupees} onChange={(e) => setAmountRupees(e.target.value)} className="w-28 rounded border border-slate-300 px-3 py-2 text-sm" />
            <select value={method} onChange={(e) => setMethod(e.target.value as typeof method)} className="rounded border border-slate-300 px-3 py-2 text-sm">
              <option value="SIMULATED_CARD">SIMULATED_CARD</option>
              <option value="SIMULATED_CASH">SIMULATED_CASH</option>
              <option value="SIMULATED_UPI">SIMULATED_UPI</option>
            </select>
            <button type="button" onClick={() => payMut.mutate()} className="rounded bg-emerald-700 px-4 py-2 text-sm font-semibold text-white">
              Record Simulated Payment
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
