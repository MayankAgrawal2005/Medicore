'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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

export function NurseOverview() {
  const { user } = useAuth();
  const patients = useQuery({
    queryKey: ['nurse', 'patients'],
    queryFn: () => apiFetch<{ pagination: { total: number } }>('/patients?limit=1')
  });
  const appts = useQuery({
    queryKey: ['nurse', 'appointments'],
    queryFn: () => apiFetch<{ pagination: { total: number } }>('/appointments?limit=1')
  });
  const encounters = useQuery({
    queryKey: ['nurse', 'encounters'],
    queryFn: () => apiFetch<{ pagination: { total: number } }>('/encounters?limit=1')
  });

  return (
    <div>
      <PageHeader
        title={`Nurse ${user?.staff?.firstName ?? ''} ${user?.staff?.lastName ?? ''}`}
        subtitle="Assigned patient care & vitals recording (diagnoses & prescriptions restricted to doctors)."
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <MetricCard label="Assigned Patients" value={patients.data?.pagination.total ?? 0} />
        <MetricCard label="Assigned Appointments" value={appts.data?.pagination.total ?? 0} />
        <MetricCard label="Active Encounters" value={encounters.data?.pagination.total ?? 0} />
      </div>
    </div>
  );
}

export function NursePatientsView() {
  const { data, isLoading } = useQuery({
    queryKey: ['nurse', 'patients-list'],
    queryFn: () => apiFetch<{ items: Array<{ id: string; mrn: string; firstName: string; lastName: string; bloodGroup?: string }> }>('/patients?limit=50')
  });
  if (isLoading) return <LoadingSkeleton rows={3} />;
  return (
    <div>
      <PageHeader title="Assigned Patients" />
      {(data?.items ?? []).length === 0 ? (
        <EmptyState title="No assigned patients" />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {data!.items.map((p) => (
            <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="font-semibold">{p.firstName} {p.lastName}</p>
              <p className="text-xs text-slate-500">MRN: {p.mrn} • Blood Group: {p.bloodGroup ?? '—'}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function NurseAppointmentsView() {
  const { data, isLoading } = useQuery({
    queryKey: ['nurse', 'appts-list'],
    queryFn: () =>
      apiFetch<{ items: Array<{ id: string; startAt: string; status: string; patient: { firstName: string; lastName: string; mrn: string } }> }>('/appointments?limit=50')
  });
  if (isLoading) return <LoadingSkeleton rows={3} />;
  return (
    <div>
      <PageHeader title="Assigned Appointments" />
      <div className="space-y-2">
        {(data?.items ?? []).map((a) => (
          <div key={a.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4">
            <div>
              <p className="font-medium">{a.patient.firstName} {a.patient.lastName} ({a.patient.mrn})</p>
              <p className="text-xs text-slate-500">{a.startAt.slice(0, 16)}</p>
            </div>
            <StatusBadge status={a.status} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function NurseVitalsView() {
  const qc = useQueryClient();
  const [encId, setEncId] = useState('');
  const [temp, setTemp] = useState('36.8');
  const [sys, setSys] = useState('120');
  const [dia, setDia] = useState('80');
  const [hr, setHr] = useState('72');
  const [spo2, setSpo2] = useState('98');
  const [msg, setMsg] = useState<string | null>(null);

  const encounters = useQuery({
    queryKey: ['nurse', 'encounters-list'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          status: string;
          chiefComplaint: string;
          patient: { firstName: string; lastName: string };
          vitals: Array<{ id: string; temperatureCelsius?: number; systolicBp?: number; diastolicBp?: number; heartRateBpm?: number; spo2Percent?: number }>;
        }>;
      }>('/encounters?limit=50')
  });

  const activeEnc = encId || encounters.data?.items.find((e) => e.status !== 'COMPLETED')?.id || encounters.data?.items[0]?.id || '';

  const vitalsMut = useMutation({
    mutationFn: () =>
      apiFetch(`/encounters/${activeEnc}/vitals`, {
        method: 'POST',
        body: JSON.stringify({
          temperatureCelsius: Number(temp),
          systolicBp: Number(sys),
          diastolicBp: Number(dia),
          heartRateBpm: Number(hr),
          spo2Percent: Number(spo2)
        })
      }),
    onSuccess: () => {
      setMsg('Synthetic vitals recorded.');
      void qc.invalidateQueries({ queryKey: ['nurse', 'encounters-list'] });
    },
    onError: (e) => setMsg(e instanceof ApiError ? e.message : 'Failed to record vitals')
  });

  if (encounters.isLoading) return <LoadingSkeleton rows={3} />;

  return (
    <div>
      <PageHeader title="Record Patient Vitals" subtitle="Permitted nursing care operations only." />
      {msg && <p className="mb-4 rounded-lg bg-slate-100 p-3 text-sm">{msg}</p>}

      <div className="mb-6 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-6">
        <select value={activeEnc} onChange={(e) => setEncId(e.target.value)} className="sm:col-span-2 rounded border border-slate-300 px-2 py-2 text-xs">
          {(encounters.data?.items ?? []).map((e) => (
            <option key={e.id} value={e.id}>{e.patient.firstName} — {e.chiefComplaint} ({e.status})</option>
          ))}
        </select>
        <input value={temp} onChange={(e) => setTemp(e.target.value)} placeholder="Temp °C" className="rounded border border-slate-300 px-2 py-2 text-xs" />
        <input value={sys} onChange={(e) => setSys(e.target.value)} placeholder="Sys BP" className="rounded border border-slate-300 px-2 py-2 text-xs" />
        <input value={dia} onChange={(e) => setDia(e.target.value)} placeholder="Dia BP" className="rounded border border-slate-300 px-2 py-2 text-xs" />
        <input value={hr} onChange={(e) => setHr(e.target.value)} placeholder="HR bpm" className="rounded border border-slate-300 px-2 py-2 text-xs" />
        <input value={spo2} onChange={(e) => setSpo2(e.target.value)} placeholder="SpO2 %" className="rounded border border-slate-300 px-2 py-2 text-xs" />
        <button type="button" onClick={() => vitalsMut.mutate()} className="rounded bg-teal-700 px-3 py-2 text-xs font-semibold text-white">
          Record Vitals
        </button>
      </div>

      <div className="space-y-3">
        {(encounters.data?.items ?? []).map((e) => (
          <div key={e.id} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <p className="font-semibold">{e.patient.firstName} {e.patient.lastName} — {e.chiefComplaint}</p>
              <StatusBadge status={e.status} />
            </div>
            {e.vitals.length > 0 && (
              <p className="mt-2 text-xs text-slate-600">
                Latest: Temp {e.vitals[0].temperatureCelsius ?? '—'}°C • BP {e.vitals[0].systolicBp ?? '—'}/{e.vitals[0].diastolicBp ?? '—'} • HR {e.vitals[0].heartRateBpm ?? '—'} bpm • SpO2 {e.vitals[0].spo2Percent ?? '—'}%
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
