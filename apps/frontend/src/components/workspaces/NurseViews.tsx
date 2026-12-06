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
        <MetricCard label="Active Consultations" value={encounters.data?.pagination.total ?? 0} />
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
  const [temp, setTemp] = useState('');
  const [sys, setSys] = useState('');
  const [dia, setDia] = useState('');
  const [hr, setHr] = useState('');
  const [spo2, setSpo2] = useState('');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const encounters = useQuery({
    queryKey: ['nurse', 'encounters-list'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          status: string;
          startedAt: string;
          chiefComplaint: string;
          patient: { firstName: string; lastName: string; mrn?: string; careAssignments?: Array<{ id: string }> };
          provider?: { specialty: string; staff: { firstName: string; lastName: string } };
          appointment?: { startAt: string; reason: string } | null;
          vitals: Array<{
            id: string;
            recordedAt: string;
            temperatureCelsius?: number;
            systolicBp?: number;
            diastolicBp?: number;
            heartRateBpm?: number;
            spo2Percent?: number;
            recordedByStaff?: { firstName: string; lastName: string } | null;
          }>;
        }>;
      }>('/encounters?limit=50')
  });

  const claimedEncounters = (encounters.data?.items ?? []).filter((e) => (e.patient.careAssignments?.length ?? 0) > 0);
  const activeEnc = encId || claimedEncounters.find((e) => e.status !== 'COMPLETED')?.id || claimedEncounters[0]?.id || '';
  const selectedEncounter = claimedEncounters.find((e) => e.id === activeEnc);

  const claimMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/encounters/${id}/claim-nurse`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: (_res, id) => {
      setEncId(id);
      setMsg({ type: 'ok', text: 'Consultation claimed into your nursing queue.' });
      void qc.invalidateQueries({ queryKey: ['nurse'] });
    },
    onError: (e) => setMsg({ type: 'err', text: e instanceof ApiError ? e.message : 'Failed to claim consultation' })
  });

  const vitalsMut = useMutation({
    mutationFn: () => {
      const payload: Record<string, number> = {};
      if (temp.trim()) payload.temperatureCelsius = Number(temp);
      if (sys.trim()) payload.systolicBp = Number(sys);
      if (dia.trim()) payload.diastolicBp = Number(dia);
      if (hr.trim()) payload.heartRateBpm = Number(hr);
      if (spo2.trim()) payload.spo2Percent = Number(spo2);
      if (Object.keys(payload).length === 0) {
        throw new ApiError(400, 'BAD_REQUEST', 'Enter at least one vital sign measurement.');
      }
      return apiFetch(`/encounters/${activeEnc}/vitals`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    },
    onSuccess: () => {
      setTemp('');
      setSys('');
      setDia('');
      setHr('');
      setSpo2('');
      setMsg({ type: 'ok', text: 'Patient vitals recorded and shared with the consulting doctor.' });
      void qc.invalidateQueries({ queryKey: ['nurse', 'encounters-list'] });
    },
    onError: (e) => setMsg({ type: 'err', text: e instanceof ApiError ? e.message : 'Failed to record vitals' })
  });

  if (encounters.isLoading) return <LoadingSkeleton rows={3} />;

  return (
    <div className="space-y-6">
      <PageHeader title="Nursing Work Queue & Vitals" subtitle="Claim department consultations and record patient vital signs." />
      {msg && (
        <p className={`rounded-xl border p-3 text-sm ${msg.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-700'}`}>
          {msg.text}
        </p>
      )}

      {claimedEncounters.length === 0 ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          Claim a checked-in consultation below to record patient vitals.
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div>
            <label htmlFor="nurseEncSelect" className="mb-1 block text-xs font-semibold text-slate-700">
              Patient &amp; Consultation
            </label>
            <select
              id="nurseEncSelect"
              value={activeEnc}
              onChange={(e) => setEncId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              {claimedEncounters.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.patient.firstName} {e.patient.lastName} ({e.patient.mrn ?? '—'}) — {e.chiefComplaint} ({e.status})
                </option>
              ))}
            </select>
            {selectedEncounter && (
              <p className="mt-1.5 text-xs text-slate-500">
                Assigned Doctor:{' '}
                <strong>
                  {selectedEncounter.provider?.staff
                    ? `Dr. ${selectedEncounter.provider.staff.firstName} ${selectedEncounter.provider.staff.lastName}`
                    : '—'}
                </strong>{' '}
                • Consultation Date:{' '}
                {new Date(selectedEncounter.startedAt).toLocaleString('en-IN', {
                  timeZone: 'Asia/Kolkata',
                  dateStyle: 'medium',
                  timeStyle: 'short'
                })}{' '}
                IST
              </p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-5">
            <div>
              <label htmlFor="vTemp" className="mb-1 block text-xs font-semibold text-slate-700">Body Temperature (°C)</label>
              <input id="vTemp" type="number" step="0.1" min={30} max={45} value={temp} onChange={(e) => setTemp(e.target.value)} placeholder="e.g., 37.0" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <div>
              <label htmlFor="vSys" className="mb-1 block text-xs font-semibold text-slate-700">Systolic BP (mmHg)</label>
              <input id="vSys" type="number" min={40} max={300} value={sys} onChange={(e) => setSys(e.target.value)} placeholder="e.g., 120" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <div>
              <label htmlFor="vDia" className="mb-1 block text-xs font-semibold text-slate-700">Diastolic BP (mmHg)</label>
              <input id="vDia" type="number" min={20} max={200} value={dia} onChange={(e) => setDia(e.target.value)} placeholder="e.g., 80" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <div>
              <label htmlFor="vHr" className="mb-1 block text-xs font-semibold text-slate-700">Heart Rate (bpm)</label>
              <input id="vHr" type="number" min={20} max={250} value={hr} onChange={(e) => setHr(e.target.value)} placeholder="e.g., 72" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <div>
              <label htmlFor="vSpo2" className="mb-1 block text-xs font-semibold text-slate-700">Oxygen Saturation (%)</label>
              <input id="vSpo2" type="number" min={50} max={100} value={spo2} onChange={(e) => setSpo2(e.target.value)} placeholder="e.g., 98" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            </div>
          </div>

          <button
            type="button"
            disabled={vitalsMut.isPending || !activeEnc}
            onClick={() => vitalsMut.mutate()}
            className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {vitalsMut.isPending ? 'Saving...' : 'Record Vitals'}
          </button>
        </div>
      )}

      <div className="space-y-3">
        {(encounters.data?.items ?? []).map((e) => {
          const isClaimed = (e.patient.careAssignments?.length ?? 0) > 0;
          return (
            <div key={e.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-slate-900">
                    {e.patient.firstName} {e.patient.lastName} {e.patient.mrn ? `(${e.patient.mrn})` : ''} — {e.chiefComplaint}
                  </p>
                  <p className="text-xs text-slate-500">
                    {e.provider?.staff ? `Doctor: Dr. ${e.provider.staff.firstName} ${e.provider.staff.lastName} • ` : ''}
                    {new Date(e.appointment?.startAt ?? e.startedAt).toLocaleString('en-IN', {
                      timeZone: 'Asia/Kolkata',
                      dateStyle: 'medium',
                      timeStyle: 'short'
                    })}{' '}
                    IST
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={e.status} />
                  {!isClaimed && (e.status === 'OPEN' || e.status === 'IN_PROGRESS') && (
                    <button
                      type="button"
                      disabled={claimMut.isPending}
                      onClick={() => claimMut.mutate(e.id)}
                      className="rounded bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      Claim Consultation
                    </button>
                  )}
                </div>
              </div>
              {e.vitals.length > 0 && (
                <div className="space-y-1 border-t border-slate-100 pt-2">
                  {e.vitals.slice(0, 3).map((v) => (
                    <p key={v.id} className="text-xs text-slate-600">
                      Temp {v.temperatureCelsius ?? '—'}°C • BP {v.systolicBp ?? '—'}/{v.diastolicBp ?? '—'} mmHg • HR {v.heartRateBpm ?? '—'} bpm • SpO2 {v.spo2Percent ?? '—'}%
                      {v.recordedByStaff ? ` • Recorded by ${v.recordedByStaff.firstName} ${v.recordedByStaff.lastName}` : ''}
                      {v.recordedAt ? ` (${new Date(v.recordedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'short', timeStyle: 'short' })} IST)` : ''}
                    </p>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
