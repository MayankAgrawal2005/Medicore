'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useState } from 'react';
import { ApiError, apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import {
  AccessDeniedCard,
  EmptyState,
  LoadingSkeleton,
  MetricCard,
  PageHeader,
  StatusBadge
} from '../UiPrimitives';

export function DoctorOverview() {
  const { user } = useAuth();
  const appts = useQuery({
    queryKey: ['doc', 'appointments'],
    queryFn: () => apiFetch<{ pagination: { total: number } }>('/appointments?limit=1')
  });
  const patients = useQuery({
    queryKey: ['doc', 'patients'],
    queryFn: () => apiFetch<{ pagination: { total: number } }>('/patients?limit=1')
  });
  const encounters = useQuery({
    queryKey: ['doc', 'encounters'],
    queryFn: () => apiFetch<{ pagination: { total: number } }>('/encounters?limit=1')
  });
  const rx = useQuery({
    queryKey: ['doc', 'prescriptions'],
    queryFn: () => apiFetch<{ pagination: { total: number } }>('/prescriptions?limit=1')
  });

  return (
    <div>
      <PageHeader
        title={`Dr. ${user?.staff?.firstName ?? ''} ${user?.staff?.lastName ?? ''}`}
        subtitle="Clinical workspace — assigned & consented patients only."
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard label="My Appointments" value={appts.data?.pagination.total ?? 0} />
        <MetricCard label="Assigned Patients" value={patients.data?.pagination.total ?? 0} />
        <MetricCard label="Encounters" value={encounters.data?.pagination.total ?? 0} />
        <MetricCard label="Prescriptions" value={rx.data?.pagination.total ?? 0} />
      </div>
    </div>
  );
}

export function DoctorScheduleView() {
  const { data, isLoading } = useQuery({
    queryKey: ['doc', 'appts-sched'],
    queryFn: () =>
      apiFetch<{
        items: Array<{ id: string; startAt: string; endAt: string; status: string; patient: { firstName: string; lastName: string; mrn: string } }>;
      }>('/appointments?limit=50')
  });

  if (isLoading) return <LoadingSkeleton rows={3} />;
  return (
    <div>
      <PageHeader title="My Schedule" subtitle="Assigned appointments in UTC." />
      {(data?.items ?? []).length === 0 ? (
        <EmptyState title="No scheduled appointments" />
      ) : (
        <div className="space-y-3">
          {data!.items.map((a) => (
            <div key={a.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4">
              <div>
                <p className="font-medium">{a.patient.firstName} {a.patient.lastName} ({a.patient.mrn})</p>
                <p className="text-xs text-slate-500">{a.startAt.slice(0, 16)} — {a.endAt.slice(11, 16)}</p>
              </div>
              <StatusBadge status={a.status} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function DoctorAppointmentsView() {
  const qc = useQueryClient();
  const [msg, setMsg] = useState<string | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ['doc', 'appointments-list'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          startAt: string;
          status: string;
          reason: string;
          patient: { mrn: string; firstName: string; lastName: string };
        }>;
      }>('/appointments?limit=50')
  });

  const createEncMut = useMutation({
    mutationFn: (appt: { id: string; reason: string }) =>
      apiFetch('/encounters', {
        method: 'POST',
        body: JSON.stringify({ appointmentId: appt.id, chiefComplaint: appt.reason })
      }),
    onSuccess: () => {
      setMsg('Encounter created.');
      void qc.invalidateQueries({ queryKey: ['doc'] });
    },
    onError: (e) => setMsg(e instanceof ApiError ? e.message : 'Failed to create encounter')
  });

  if (isLoading) return <LoadingSkeleton rows={3} />;

  return (
    <div>
      <PageHeader title="Doctor Appointments" />
      {msg && <p className="mb-4 rounded-lg bg-slate-100 p-3 text-sm">{msg}</p>}
      <div className="space-y-3">
        {(data?.items ?? []).map((a) => (
          <div key={a.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4">
            <div>
              <p className="font-medium">{a.patient.firstName} {a.patient.lastName} ({a.patient.mrn})</p>
              <p className="text-xs text-slate-500">{a.startAt.slice(0, 16)} • {a.reason}</p>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={a.status} />
              {(a.status === 'CHECKED_IN' || a.status === 'CONFIRMED' || a.status === 'SCHEDULED') && (
                <button
                  type="button"
                  onClick={() => createEncMut.mutate({ id: a.id, reason: a.reason })}
                  className="rounded bg-teal-700 px-3 py-1 text-xs font-semibold text-white"
                >
                  Open Encounter
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DoctorPatientsView() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ['doc', 'assigned-patients'],
    queryFn: () =>
      apiFetch<{ items: Array<{ id: string; mrn: string; firstName: string; lastName: string; bloodGroup?: string }> }>('/patients?limit=50')
  });

  const summary = useQuery({
    queryKey: ['doc', 'clinical-summary', selectedId],
    enabled: Boolean(selectedId),
    retry: false,
    queryFn: () =>
      apiFetch<{
        clinicalSummary: {
          mrn: string;
          firstName: string;
          lastName: string;
          encounters: Array<{ id: string; chiefComplaint: string; status: string }>;
        };
      }>(`/patients/${selectedId}/clinical-summary`)
  });

  if (isLoading) return <LoadingSkeleton rows={3} />;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div>
        <PageHeader title="Assigned Patients" subtitle="Only patients with an active CareAssignment appear here." />
        <div className="space-y-2">
          {(data?.items ?? []).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelectedId(p.id)}
              className={`w-full rounded-xl border p-4 text-left ${selectedId === p.id ? 'border-teal-600 bg-teal-50/40' : 'border-slate-200 bg-white'}`}
            >
              <p className="font-semibold">{p.firstName} {p.lastName}</p>
              <p className="text-xs text-slate-500">MRN: {p.mrn} • Blood Group: {p.bloodGroup ?? '—'}</p>
            </button>
          ))}
        </div>
      </div>

      <div>
        <PageHeader title="Consented Clinical Summary" />
        {!selectedId ? (
          <EmptyState title="Select a patient" description="Consent is checked server-side before displaying clinical records." />
        ) : summary.isLoading ? (
          <LoadingSkeleton rows={2} />
        ) : summary.isError ? (
          <AccessDeniedCard
            message={
              summary.error instanceof ApiError
                ? summary.error.message
                : 'Consent missing or revoked for this patient.'
            }
          />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h2 className="font-semibold">{summary.data!.clinicalSummary.firstName} {summary.data!.clinicalSummary.lastName}</h2>
            <p className="text-xs text-slate-500">Encounters: {summary.data!.clinicalSummary.encounters.length}</p>
            {summary.data!.clinicalSummary.encounters.map((e) => (
              <div key={e.id} className="rounded border border-slate-100 p-3 text-sm">
                <div className="flex justify-between"><span>{e.chiefComplaint}</span><StatusBadge status={e.status} /></div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function DoctorEncountersView() {
  const qc = useQueryClient();
  const [diagInput, setDiagInput] = useState<Record<string, { code: string; desc: string }>>({});
  const [notesInput, setNotesInput] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['doc', 'encounters-list'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          status: string;
          chiefComplaint: string;
          clinicalNotes?: string;
          patient: { firstName: string; lastName: string; mrn: string };
          vitals: Array<{ temperatureCelsius?: number; heartRateBpm?: number; spo2Percent?: number }>;
          diagnoses: Array<{ id: string; icd10Code: string; description: string }>;
        }>;
      }>('/encounters?limit=50')
  });

  const startMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/encounters/${id}/start`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['doc'] })
  });

  const completeMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/encounters/${id}/complete`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['doc'] }),
    onError: (e) => setMsg(e instanceof ApiError ? e.message : 'Cannot complete')
  });

  const diagMut = useMutation({
    mutationFn: ({ id, code, desc }: { id: string; code: string; desc: string }) =>
      apiFetch(`/encounters/${id}/diagnoses`, {
        method: 'POST',
        body: JSON.stringify({ icd10Code: code, description: desc, isPrimary: true })
      }),
    onSuccess: () => {
      setMsg('Diagnosis recorded.');
      void qc.invalidateQueries({ queryKey: ['doc'] });
    },
    onError: (e) => setMsg(e instanceof ApiError ? e.message : 'Failed')
  });

  const notesMut = useMutation({
    mutationFn: ({ id, notes }: { id: string; notes: string }) =>
      apiFetch(`/encounters/${id}/notes`, {
        method: 'PATCH',
        body: JSON.stringify({ clinicalNotes: notes })
      }),
    onSuccess: () => {
      setMsg('Notes saved.');
      void qc.invalidateQueries({ queryKey: ['doc'] });
    }
  });

  if (isLoading) return <LoadingSkeleton rows={3} />;

  return (
    <div>
      <PageHeader title="Doctor Encounters" subtitle="Manage encounter lifecycle, vitals review, notes, and diagnoses." />
      {msg && <p className="mb-4 rounded-lg bg-slate-100 p-3 text-sm">{msg}</p>}
      <div className="space-y-4">
        {(data?.items ?? []).map((enc) => (
          <div key={enc.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-semibold">{enc.patient.firstName} {enc.patient.lastName} ({enc.patient.mrn})</h2>
                <p className="text-sm text-slate-600">Chief Complaint: {enc.chiefComplaint}</p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={enc.status} />
                {enc.status === 'OPEN' && (
                  <button type="button" onClick={() => startMut.mutate(enc.id)} className="rounded bg-teal-700 px-3 py-1 text-xs font-semibold text-white">Start</button>
                )}
                {enc.status === 'IN_PROGRESS' && (
                  <button type="button" onClick={() => completeMut.mutate(enc.id)} className="rounded bg-emerald-700 px-3 py-1 text-xs font-semibold text-white">Complete</button>
                )}
              </div>
            </div>

            {enc.vitals.length > 0 && (
              <p className="text-xs text-slate-600">
                Vitals: Temp {enc.vitals[0].temperatureCelsius ?? '—'}°C • HR {enc.vitals[0].heartRateBpm ?? '—'} bpm • SpO2 {enc.vitals[0].spo2Percent ?? '—'}%
              </p>
            )}

            {enc.status !== 'COMPLETED' && enc.status !== 'CANCELLED' && (
              <div className="grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2">
                <div className="flex gap-2">
                  <input
                    placeholder="ICD-10 (e.g. Z00.00)"
                    value={diagInput[enc.id]?.code ?? ''}
                    onChange={(e) => setDiagInput({ ...diagInput, [enc.id]: { code: e.target.value, desc: diagInput[enc.id]?.desc ?? '' } })}
                    className="w-28 rounded border border-slate-300 px-2 py-1 text-xs"
                  />
                  <input
                    placeholder="Synthetic diagnosis"
                    value={diagInput[enc.id]?.desc ?? ''}
                    onChange={(e) => setDiagInput({ ...diagInput, [enc.id]: { code: diagInput[enc.id]?.code ?? '', desc: e.target.value } })}
                    className="flex-1 rounded border border-slate-300 px-2 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => diagMut.mutate({ id: enc.id, code: diagInput[enc.id]?.code ?? 'Z00.00', desc: diagInput[enc.id]?.desc ?? 'Synthetic exam' })}
                    className="rounded bg-slate-900 px-2.5 py-1 text-xs text-white"
                  >
                    Add Dx
                  </button>
                </div>

                <div className="flex gap-2">
                  <input
                    placeholder="Clinical notes..."
                    defaultValue={enc.clinicalNotes ?? ''}
                    onChange={(e) => setNotesInput({ ...notesInput, [enc.id]: e.target.value })}
                    className="flex-1 rounded border border-slate-300 px-2 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => notesMut.mutate({ id: enc.id, notes: notesInput[enc.id] ?? '' })}
                    className="rounded border border-slate-300 px-2.5 py-1 text-xs"
                  >
                    Save Notes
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

export function DoctorPrescriptionsView() {
  const qc = useQueryClient();
  const [encId, setEncId] = useState('');
  const [med, setMed] = useState('Synthetic Vitamin D3');
  const [dosage, setDosage] = useState('1000 IU');
  const [freq, setFreq] = useState('Once daily');
  const [days, setDays] = useState(30);
  const [msg, setMsg] = useState<string | null>(null);

  const encounters = useQuery({
    queryKey: ['doc', 'encounters-for-rx'],
    queryFn: () => apiFetch<{ items: Array<{ id: string; chiefComplaint: string; patient: { firstName: string; lastName: string } }> }>('/encounters?limit=50')
  });
  const rxList = useQuery({
    queryKey: ['doc', 'rx-list'],
    queryFn: () =>
      apiFetch<{
        items: Array<{ id: string; status: string; items: Array<{ id: string; medicationName: string; dosage: string }> }>;
      }>('/prescriptions?limit=50')
  });

  const activeEnc = encId || encounters.data?.items[0]?.id || '';

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/prescriptions', {
        method: 'POST',
        body: JSON.stringify({
          encounterId: activeEnc,
          items: [{ medicationName: med, dosage, route: 'Oral', frequency: freq, durationDays: Number(days), quantity: Number(days) }]
        })
      }),
    onSuccess: () => {
      setMsg('Draft prescription created.');
      void qc.invalidateQueries({ queryKey: ['doc', 'rx-list'] });
    },
    onError: (e) => setMsg(e instanceof ApiError ? e.message : 'Failed')
  });

  const issueMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/prescriptions/${id}/issue`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['doc', 'rx-list'] })
  });

  return (
    <div>
      <PageHeader title="Prescriptions" subtitle="Manual synthetic medication orders (no AI recommendations)." />
      {msg && <p className="mb-4 rounded-lg bg-slate-100 p-3 text-sm">{msg}</p>}
      <div className="mb-6 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-5">
        <select value={activeEnc} onChange={(e) => setEncId(e.target.value)} className="rounded border border-slate-300 px-2 py-2 text-xs">
          {(encounters.data?.items ?? []).map((e) => (
            <option key={e.id} value={e.id}>{e.patient.firstName} — {e.chiefComplaint}</option>
          ))}
        </select>
        <input value={med} onChange={(e) => setMed(e.target.value)} placeholder="Medication" className="rounded border border-slate-300 px-2 py-2 text-xs" />
        <input value={dosage} onChange={(e) => setDosage(e.target.value)} placeholder="Dosage" className="rounded border border-slate-300 px-2 py-2 text-xs" />
        <input value={freq} onChange={(e) => setFreq(e.target.value)} placeholder="Frequency" className="rounded border border-slate-300 px-2 py-2 text-xs" />
        <input type="number" min={1} max={365} value={days} onChange={(e) => setDays(Number(e.target.value))} placeholder="Days" className="rounded border border-slate-300 px-2 py-2 text-xs" />
        <button type="button" onClick={() => createMut.mutate()} className="rounded bg-teal-700 px-3 py-2 text-xs font-semibold text-white">
          Create Draft
        </button>
      </div>

      <div className="space-y-3">
        {(rxList.data?.items ?? []).map((rx) => (
          <div key={rx.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-sm">
              {rx.items.map((i) => `${i.medicationName} (${i.dosage})`).join(', ')}
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={rx.status} />
              {rx.status === 'DRAFT' && (
                <button type="button" onClick={() => issueMut.mutate(rx.id)} className="rounded bg-emerald-700 px-3 py-1 text-xs font-semibold text-white">
                  Issue
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DoctorLabOrdersView() {
  const qc = useQueryClient();
  const [encId, setEncId] = useState('');
  const [testId, setTestId] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const encounters = useQuery({
    queryKey: ['doc', 'encounters-for-lab'],
    queryFn: () => apiFetch<{ items: Array<{ id: string; chiefComplaint: string; patient: { firstName: string } }> }>('/encounters?limit=50')
  });
  const tests = useQuery({
    queryKey: ['lab-tests'],
    queryFn: () => apiFetch<{ items: Array<{ id: string; code: string; name: string }> }>('/lab-tests')
  });
  const orders = useQuery({
    queryKey: ['doc', 'lab-orders'],
    queryFn: () =>
      apiFetch<{ items: Array<{ id: string; status: string; labTest: { name: string }; results: Array<{ resultValue: string; unit: string }> }> }>('/lab-orders?limit=50')
  });

  const activeEnc = encId || encounters.data?.items[0]?.id || '';
  const activeTest = testId || tests.data?.items[0]?.id || '';

  const orderMut = useMutation({
    mutationFn: () =>
      apiFetch('/lab-orders', {
        method: 'POST',
        body: JSON.stringify({ encounterId: activeEnc, labTestId: activeTest, priority: 'ROUTINE' })
      }),
    onSuccess: () => {
      setMsg('Lab order created.');
      void qc.invalidateQueries({ queryKey: ['doc', 'lab-orders'] });
    },
    onError: (e) => setMsg(e instanceof ApiError ? e.message : 'Failed')
  });

  return (
    <div>
      <PageHeader title="Laboratory Orders" />
      {msg && <p className="mb-4 rounded-lg bg-slate-100 p-3 text-sm">{msg}</p>}
      <div className="mb-6 flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <select value={activeEnc} onChange={(e) => setEncId(e.target.value)} className="rounded border border-slate-300 px-3 py-2 text-sm">
          {(encounters.data?.items ?? []).map((e) => (
            <option key={e.id} value={e.id}>{e.patient.firstName} — {e.chiefComplaint}</option>
          ))}
        </select>
        <select value={activeTest} onChange={(e) => setTestId(e.target.value)} className="rounded border border-slate-300 px-3 py-2 text-sm">
          {(tests.data?.items ?? []).map((t) => (
            <option key={t.id} value={t.id}>{t.name} ({t.code})</option>
          ))}
        </select>
        <button type="button" onClick={() => orderMut.mutate()} className="rounded bg-teal-700 px-4 py-2 text-sm font-semibold text-white">
          Order Lab Test
        </button>
      </div>
      <div className="space-y-3">
        {(orders.data?.items ?? []).map((o) => (
          <div key={o.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4">
            <div>
              <p className="font-medium">{o.labTest.name}</p>
              {o.results.length > 0 && <p className="text-xs text-slate-600">Result: {o.results[0].resultValue} {o.results[0].unit}</p>}
            </div>
            <StatusBadge status={o.status} />
          </div>
        ))}
      </div>
    </div>
  );
}
