'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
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
        <MetricCard label="Consultations" value={encounters.data?.pagination.total ?? 0} />
        <MetricCard label="Prescriptions" value={rx.data?.pagination.total ?? 0} />
      </div>
    </div>
  );
}

export function DoctorScheduleView() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [dayOfWeek, setDayOfWeek] = useState(1);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('17:00');
  const [editSlot, setEditSlot] = useState<{ id: string; startTime: string; endTime: string } | null>(null);
  const [leaveDate, setLeaveDate] = useState('');
  const [leaveReason, setLeaveReason] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const providers = useQuery({
    queryKey: ['doc', 'providers-self'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          timezone: string;
          consultationMinutes: number;
          staff: { id: string; firstName: string; lastName: string };
        }>;
      }>('/providers?limit=100')
  });

  const myProvider = (providers.data?.items ?? []).find((p) => p.staff.id === user?.staff?.id);

  const availability = useQuery({
    queryKey: ['doc', 'availability', myProvider?.id],
    enabled: Boolean(myProvider?.id),
    queryFn: () =>
      apiFetch<{
        availabilities: Array<{ id: string; dayOfWeek: number; startTime: string; endTime: string; timezone: string; isActive: boolean }>;
      }>(`/providers/${myProvider!.id}/availability`)
  });

  const leaves = useQuery({
    queryKey: ['doc', 'leaves', myProvider?.id],
    enabled: Boolean(myProvider?.id),
    queryFn: () =>
      apiFetch<{
        leaves: Array<{ id: string; leaveDate: string; reason?: string | null }>;
      }>(`/providers/${myProvider!.id}/leaves`)
  });

  const { data, isLoading } = useQuery({
    queryKey: ['doc', 'appts-sched'],
    queryFn: () =>
      apiFetch<{
        items: Array<{ id: string; startAt: string; endAt: string; status: string; patient: { firstName: string; lastName: string; mrn: string } }>;
      }>('/appointments?limit=50')
  });

  const addAvailMut = useMutation({
    mutationFn: () =>
      apiFetch(`/providers/${myProvider!.id}/availability`, {
        method: 'POST',
        body: JSON.stringify({
          dayOfWeek: Number(dayOfWeek),
          startTime,
          endTime,
          timezone: 'Asia/Kolkata'
        })
      }),
    onSuccess: () => {
      setMsg({ type: 'ok', text: 'Availability period added.' });
      void qc.invalidateQueries({ queryKey: ['doc', 'availability'] });
    },
    onError: (e) => setMsg({ type: 'err', text: e instanceof ApiError ? e.message : 'Failed to add availability' })
  });

  const updateAvailMut = useMutation({
    mutationFn: (payload: { id: string; isActive?: boolean; startTime?: string; endTime?: string }) =>
      apiFetch<{ availability: { warning?: string } }>(`/providers/${myProvider!.id}/availability/${payload.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
          ...(payload.startTime ? { startTime: payload.startTime } : {}),
          ...(payload.endTime ? { endTime: payload.endTime } : {})
        })
      }),
    onSuccess: (res) => {
      setEditSlot(null);
      setMsg({
        type: 'ok',
        text: res.availability?.warning ? `Schedule updated. Warning: ${res.availability.warning}` : 'Schedule updated.'
      });
      void qc.invalidateQueries({ queryKey: ['doc', 'availability'] });
    },
    onError: (e) => setMsg({ type: 'err', text: e instanceof ApiError ? e.message : 'Update failed' })
  });

  const deleteAvailMut = useMutation({
    mutationFn: (availabilityId: string) =>
      apiFetch(`/providers/${myProvider!.id}/availability/${availabilityId}`, { method: 'DELETE' }),
    onSuccess: () => {
      setMsg({ type: 'ok', text: 'Availability period removed.' });
      void qc.invalidateQueries({ queryKey: ['doc', 'availability'] });
    },
    onError: (e) => setMsg({ type: 'err', text: e instanceof ApiError ? e.message : 'Cannot remove availability period' })
  });

  const addLeaveMut = useMutation({
    mutationFn: () =>
      apiFetch<{ warning?: string }>(`/providers/${myProvider!.id}/leaves`, {
        method: 'POST',
        body: JSON.stringify({ leaveDate, reason: leaveReason.trim() || undefined })
      }),
    onSuccess: (res) => {
      setLeaveDate('');
      setLeaveReason('');
      setMsg({
        type: 'ok',
        text: res.warning ? `Date marked unavailable. Warning: ${res.warning}` : 'Date marked unavailable.'
      });
      void qc.invalidateQueries({ queryKey: ['doc', 'leaves'] });
    },
    onError: (e) => setMsg({ type: 'err', text: e instanceof ApiError ? e.message : 'Failed to mark leave date' })
  });

  const deleteLeaveMut = useMutation({
    mutationFn: (leaveId: string) => apiFetch(`/providers/${myProvider!.id}/leaves/${leaveId}`, { method: 'DELETE' }),
    onSuccess: () => {
      setMsg({ type: 'ok', text: 'Leave date removed.' });
      void qc.invalidateQueries({ queryKey: ['doc', 'leaves'] });
    },
    onError: (e) => setMsg({ type: 'err', text: e instanceof ApiError ? e.message : 'Failed to remove leave date' })
  });

  const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
  const tz = myProvider?.timezone || 'Asia/Kolkata';
  const durationMins = myProvider?.consultationMinutes ?? 30;
  const allAvails = availability.data?.availabilities ?? [];
  const filteredAppts = (data?.items ?? []).filter((a) => {
    if (dateFilter && !a.startAt.startsWith(dateFilter)) return false;
    if (statusFilter && a.status !== statusFilter) return false;
    return true;
  });

  if (isLoading) return <LoadingSkeleton rows={3} />;
  return (
    <div className="space-y-6">
      <PageHeader title="My Weekly Schedule & Availability" subtitle="Configure weekly clinic hours, leave dates, and view booked appointments (IST)." />
      {msg && (
        <p className={`rounded-xl border p-3 text-sm ${msg.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-700'}`}>
          {msg.text}
        </p>
      )}

      {myProvider && (
        <>
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-800">Weekly Availability (Monday – Sunday • {tz})</h3>
              <span className="text-xs text-slate-500">Slot duration: {durationMins} min</span>
            </div>

            <div className="grid gap-3 rounded-lg border border-slate-100 bg-slate-50 p-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">Day of Week</label>
                <select value={dayOfWeek} onChange={(e) => setDayOfWeek(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs">
                  {WEEK_ORDER.map((idx) => (
                    <option key={idx} value={idx}>{DAY_NAMES[idx]}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">Start Time (IST)</label>
                <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">End Time (IST)</label>
                <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs" />
              </div>
              <div className="flex items-end">
                <button
                  type="button"
                  disabled={addAvailMut.isPending}
                  onClick={() => addAvailMut.mutate()}
                  className="w-full rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {addAvailMut.isPending ? 'Adding...' : '+ Add Period'}
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {WEEK_ORDER.map((dow) => {
                const daySlots = allAvails.filter((a) => a.dayOfWeek === dow);
                const hasActive = daySlots.some((s) => s.isActive);
                return (
                  <div key={dow} className="flex flex-wrap items-start justify-between gap-3 p-3.5">
                    <div className="min-w-[140px]">
                      <p className="text-sm font-semibold text-slate-900">{DAY_NAMES[dow]}</p>
                      <span className={`inline-block mt-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${hasActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                        {hasActive ? 'Available' : 'Unavailable'}
                      </span>
                    </div>
                    <div className="flex-1 space-y-2">
                      {daySlots.length === 0 ? (
                        <p className="text-xs text-slate-400">No availability periods configured.</p>
                      ) : (
                        daySlots.map((av) => (
                          <div key={av.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                            {editSlot?.id === av.id ? (
                              <div className="flex flex-wrap items-center gap-2">
                                <input type="time" value={editSlot.startTime} onChange={(e) => setEditSlot({ ...editSlot, startTime: e.target.value })} className="rounded border border-slate-300 bg-white px-2 py-1" />
                                <span>to</span>
                                <input type="time" value={editSlot.endTime} onChange={(e) => setEditSlot({ ...editSlot, endTime: e.target.value })} className="rounded border border-slate-300 bg-white px-2 py-1" />
                                <button type="button" onClick={() => updateAvailMut.mutate({ id: av.id, startTime: editSlot.startTime, endTime: editSlot.endTime })} className="rounded bg-blue-600 px-2.5 py-1 font-semibold text-white">Save</button>
                                <button type="button" onClick={() => setEditSlot(null)} className="rounded border border-slate-300 bg-white px-2 py-1">Cancel</button>
                              </div>
                            ) : (
                              <div>
                                <span className="font-semibold text-slate-800">{av.startTime} – {av.endTime}</span>
                                <span className="text-slate-500"> ({av.timezone} • {durationMins}m slots)</span>
                                <span className={`ml-2 font-semibold ${av.isActive ? 'text-emerald-700' : 'text-amber-700'}`}>
                                  • {av.isActive ? 'Active' : 'Inactive'}
                                </span>
                              </div>
                            )}
                            <div className="flex flex-wrap gap-1.5">
                              <button type="button" onClick={() => setEditSlot({ id: av.id, startTime: av.startTime, endTime: av.endTime })} className="rounded border border-slate-300 bg-white px-2 py-1 font-medium text-slate-700">Edit</button>
                              <button
                                type="button"
                                onClick={() => updateAvailMut.mutate({ id: av.id, isActive: !av.isActive })}
                                className={`rounded px-2 py-1 font-medium ${av.isActive ? 'border border-amber-300 text-amber-800' : 'bg-emerald-700 text-white'}`}
                              >
                                {av.isActive ? 'Deactivate' : 'Activate'}
                              </button>
                              <button type="button" onClick={() => deleteAvailMut.mutate(av.id)} className="rounded border border-rose-200 px-2 py-1 text-rose-700 hover:bg-rose-50">Remove</button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-800">Mark Specific Dates Unavailable / Leave</h3>
            <div className="flex flex-wrap gap-3">
              <input type="date" value={leaveDate} onChange={(e) => setLeaveDate(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs" />
              <input value={leaveReason} onChange={(e) => setLeaveReason(e.target.value)} placeholder="Optional reason (e.g., Medical conference)" className="flex-1 min-w-[200px] rounded-lg border border-slate-300 px-3 py-2 text-xs" />
              <button
                type="button"
                disabled={addLeaveMut.isPending || !leaveDate}
                onClick={() => addLeaveMut.mutate()}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                Mark Unavailable
              </button>
            </div>
            {(leaves.data?.leaves ?? []).length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {leaves.data!.leaves.map((lv) => (
                  <span key={lv.id} className="inline-flex items-center gap-2 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs text-rose-800">
                    {lv.leaveDate}{lv.reason ? ` (${lv.reason})` : ''}
                    <button type="button" onClick={() => deleteLeaveMut.mutate(lv.id)} className="font-bold hover:text-rose-950">×</button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-800">Booked Appointments ({tz})</h3>
          <div className="flex flex-wrap gap-2">
            <input type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs" />
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs">
              <option value="">All Statuses</option>
              <option value="SCHEDULED">SCHEDULED</option>
              <option value="CONFIRMED">CONFIRMED</option>
              <option value="CHECKED_IN">CHECKED_IN</option>
              <option value="IN_PROGRESS">IN_PROGRESS</option>
              <option value="COMPLETED">COMPLETED</option>
            </select>
          </div>
        </div>
        {filteredAppts.length === 0 ? (
          <EmptyState title="No scheduled appointments" />
        ) : (
          filteredAppts.map((a) => (
            <div key={a.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4">
              <div>
                <p className="font-medium">{a.patient.firstName} {a.patient.lastName} ({a.patient.mrn})</p>
                <p className="text-xs text-slate-500">
                  {new Date(a.startAt).toLocaleString('en-IN', { timeZone: tz, dateStyle: 'medium', timeStyle: 'short' })} — {new Date(a.endAt).toLocaleTimeString('en-IN', { timeZone: tz, timeStyle: 'short' })} IST
                </p>
              </div>
              <StatusBadge status={a.status} />
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function DoctorAppointmentsView() {
  const qc = useQueryClient();
  const router = useRouter();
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
          encounter?: { id: string; status: string } | null;
        }>;
      }>('/appointments?limit=50')
  });

  const createEncMut = useMutation({
    mutationFn: (appt: { id: string; reason: string }) =>
      apiFetch<{ encounter: { id: string } }>('/encounters', {
        method: 'POST',
        body: JSON.stringify({ appointmentId: appt.id, chiefComplaint: appt.reason })
      }),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['doc'] });
      router.push(`/doctor/encounters?id=${res.encounter.id}`);
    },
    onError: (e) => setMsg(e instanceof ApiError ? e.message : 'Failed to open consultation')
  });

  if (isLoading) return <LoadingSkeleton rows={3} />;

  return (
    <div>
      <PageHeader title="Doctor Appointments" subtitle="Open a consultation directly from any checked-in or active appointment." />
      {msg && <p className="mb-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{msg}</p>}
      <div className="space-y-3">
        {(data?.items ?? []).map((a) => (
          <div key={a.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4">
            <div>
              <p className="font-medium">{a.patient.firstName} {a.patient.lastName} ({a.patient.mrn})</p>
              <p className="text-xs text-slate-500">
                {new Date(a.startAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })} • {a.reason}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={a.status} />
              {a.encounter ? (
                <Link
                  href={`/doctor/encounters?id=${a.encounter.id}`}
                  className="rounded bg-teal-700 px-3 py-1 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  Open Consultation
                </Link>
              ) : (a.status === 'CHECKED_IN' || a.status === 'CONFIRMED' || a.status === 'SCHEDULED') && (
                <button
                  type="button"
                  disabled={createEncMut.isPending}
                  onClick={() => createEncMut.mutate({ id: a.id, reason: a.reason })}
                  className="rounded bg-teal-700 px-3 py-1 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  Open Consultation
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
            <p className="text-xs text-slate-500">Consultations: {summary.data!.clinicalSummary.encounters.length}</p>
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
  const [selectedId, setSelectedId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'overview' | 'vitals' | 'notes' | 'rx' | 'labs' | 'history'>('overview');
  const [diagCode, setDiagCode] = useState('');
  const [diagDesc, setDiagDesc] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [medName, setMedName] = useState('');
  const [medDosage, setMedDosage] = useState('');
  const [medFreq, setMedFreq] = useState('');
  const [medRoute, setMedRoute] = useState('Oral');
  const [medDays, setMedDays] = useState('7');
  const [medQty, setMedQty] = useState('14');
  const [medNotes, setMedNotes] = useState('');
  const [labTestId, setLabTestId] = useState('');
  const [labPriority, setLabPriority] = useState<'ROUTINE' | 'URGENT'>('ROUTINE');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const idParam = new URLSearchParams(window.location.search).get('id');
      if (idParam) setSelectedId(idParam);
    }
  }, []);

  const { data, isLoading } = useQuery({
    queryKey: ['doc', 'encounters-list'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          status: string;
          chiefComplaint: string;
          clinicalNotes?: string;
          startedAt: string;
          patient: { id: string; firstName: string; lastName: string; mrn: string };
          appointment?: { id: string; startAt: string; status: string; reason: string } | null;
        }>;
      }>('/encounters?limit=50')
  });

  const activeId = selectedId || data?.items.find((e) => e.status !== 'COMPLETED')?.id || data?.items[0]?.id || '';

  const detail = useQuery({
    queryKey: ['doc', 'encounter-detail', activeId],
    enabled: Boolean(activeId),
    queryFn: () =>
      apiFetch<{
        encounter: {
          id: string;
          status: string;
          chiefComplaint: string;
          clinicalNotes?: string | null;
          consentGranted?: boolean;
          patient: { id: string; firstName: string; lastName: string; mrn: string; careAssignments?: Array<{ role: string }> };
          appointment?: { id: string; startAt: string; endAt: string; status: string; reason: string } | null;
          vitals: Array<{
            id: string;
            recordedAt: string;
            temperatureCelsius?: number;
            systolicBp?: number;
            diastolicBp?: number;
            heartRateBpm?: number;
            spo2Percent?: number;
            recordedByStaff?: { id: string; firstName: string; lastName: string } | null;
          }>;
          diagnoses: Array<{ id: string; icd10Code: string; description: string; isPrimary: boolean }>;
          prescriptions: Array<{ id: string; status: string; createdAt: string; items: Array<{ id: string; medicationName: string; dosage: string; frequency: string; durationDays: number }> }>;
          labOrders: Array<{ id: string; status: string; priority: string; labTest: { name: string; code: string; unit: string; referenceRange: string }; results: Array<{ id: string; resultValue: string; unit: string; isAbnormal: boolean; publishedAt: string | null }> }>;
        };
      }>(`/encounters/${activeId}`)
  });

  const labTests = useQuery({
    queryKey: ['doc', 'lab-tests'],
    queryFn: () => apiFetch<{ items: Array<{ id: string; code: string; name: string }> }>('/lab-tests')
  });

  const enc = detail.data?.encounter;
  useEffect(() => {
    if (enc) {
      setNotesDraft(enc.clinicalNotes ?? '');
    }
  }, [enc?.id, enc?.clinicalNotes]);

  const invalidateAll = () => {
    void qc.invalidateQueries({ queryKey: ['doc'] });
  };

  const startMut = useMutation({
    mutationFn: () => apiFetch(`/encounters/${activeId}/start`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => {
      setMsg({ type: 'ok', text: 'Consultation started.' });
      invalidateAll();
    },
    onError: (e) => setMsg({ type: 'err', text: e instanceof ApiError ? e.message : 'Cannot start consultation' })
  });

  const notesMut = useMutation({
    mutationFn: () =>
      apiFetch(`/encounters/${activeId}/notes`, {
        method: 'PATCH',
        body: JSON.stringify({ clinicalNotes: notesDraft })
      }),
    onSuccess: () => {
      setMsg({ type: 'ok', text: 'Clinical notes saved.' });
      invalidateAll();
    },
    onError: (e) => setMsg({ type: 'err', text: e instanceof ApiError ? e.message : 'Failed to save notes' })
  });

  const diagMut = useMutation({
    mutationFn: () =>
      apiFetch(`/encounters/${activeId}/diagnoses`, {
        method: 'POST',
        body: JSON.stringify({ icd10Code: diagCode, description: diagDesc, isPrimary: true })
      }),
    onSuccess: () => {
      setDiagCode('');
      setDiagDesc('');
      setMsg({ type: 'ok', text: 'Diagnosis recorded.' });
      invalidateAll();
    },
    onError: (e) => setMsg({ type: 'err', text: e instanceof ApiError ? e.message : 'Failed to add diagnosis' })
  });

  const rxMut = useMutation({
    mutationFn: () =>
      apiFetch('/prescriptions', {
        method: 'POST',
        body: JSON.stringify({
          encounterId: activeId,
          notes: medNotes || undefined,
          items: [
            {
              medicationName: medName,
              dosage: medDosage,
              route: medRoute,
              frequency: medFreq,
              durationDays: Number(medDays) || 7,
              quantity: Number(medQty) || 7
            }
          ]
        })
      }),
    onSuccess: () => {
      setMedName('');
      setMedDosage('');
      setMedFreq('');
      setMedNotes('');
      setMsg({ type: 'ok', text: 'Draft prescription created for this consultation.' });
      invalidateAll();
    },
    onError: (e) => setMsg({ type: 'err', text: e instanceof ApiError ? e.message : 'Failed to create prescription' })
  });

  const issueRxMut = useMutation({
    mutationFn: (rxId: string) => apiFetch(`/prescriptions/${rxId}/issue`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => {
      setMsg({ type: 'ok', text: 'Prescription issued.' });
      invalidateAll();
    },
    onError: (e) => setMsg({ type: 'err', text: e instanceof ApiError ? e.message : 'Failed to issue prescription' })
  });

  const labMut = useMutation({
    mutationFn: () =>
      apiFetch('/lab-orders', {
        method: 'POST',
        body: JSON.stringify({
          encounterId: activeId,
          labTestId: labTestId || labTests.data?.items[0]?.id,
          priority: labPriority
        })
      }),
    onSuccess: () => {
      setMsg({ type: 'ok', text: 'Laboratory order submitted.' });
      invalidateAll();
    },
    onError: (e) => setMsg({ type: 'err', text: e instanceof ApiError ? e.message : 'Failed to submit lab order' })
  });

  const completeMut = useMutation({
    mutationFn: () =>
      apiFetch(`/encounters/${activeId}/complete`, {
        method: 'POST',
        body: JSON.stringify({ clinicalNotes: notesDraft.trim() || undefined })
      }),
    onSuccess: () => {
      setMsg({ type: 'ok', text: 'Consultation completed and appointment synchronized for billing.' });
      invalidateAll();
    },
    onError: (e) => setMsg({ type: 'err', text: e instanceof ApiError ? e.message : 'Cannot complete consultation' })
  });

  if (isLoading) return <LoadingSkeleton rows={4} />;

  const draftRxCount = enc?.prescriptions.filter((r) => r.status === 'DRAFT').length ?? 0;
  const pendingLabCount = enc?.labOrders.filter((l) => l.status !== 'COMPLETED' && l.status !== 'CANCELLED').length ?? 0;
  const isEditable = enc && enc.status !== 'COMPLETED' && enc.status !== 'CANCELLED';

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Consultations"
        subtitle="Connected consultation workspace for vitals, notes, prescriptions, and laboratory orders."
      />
      {msg && (
        <p className={`rounded-xl border p-3 text-sm ${msg.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-700'}`}>
          {msg.text}
        </p>
      )}

      {(data?.items ?? []).length === 0 ? (
        <EmptyState title="No consultations available" description="Consultations are prepared automatically when patients check in." />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[280px,1fr]">
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Consultation Queue</h3>
            {data!.items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedId(item.id)}
                className={`w-full rounded-xl border p-3 text-left transition ${
                  item.id === activeId ? 'border-blue-500 bg-blue-50/70' : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    {item.patient.firstName} {item.patient.lastName}
                  </span>
                  <StatusBadge status={item.status} />
                </div>
                <p className="mt-1 text-xs text-slate-500">{item.patient.mrn} • {item.chiefComplaint}</p>
              </button>
            ))}
          </div>

          {detail.isLoading ? (
            <LoadingSkeleton rows={4} />
          ) : detail.error ? (
            <AccessDeniedCard message={detail.error instanceof ApiError ? detail.error.message : 'Unable to load consultation (check patient consent or care assignment).'} />
          ) : enc ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-bold text-slate-900">
                      {enc.patient.firstName} {enc.patient.lastName} ({enc.patient.mrn})
                    </h2>
                    <StatusBadge status={enc.status} />
                    {enc.consentGranted && <StatusBadge status="GRANTED" />}
                  </div>
                  <p className="mt-1 text-sm text-slate-600">Reason / Chief Complaint: {enc.chiefComplaint}</p>
                  {enc.appointment && (
                    <p className="mt-0.5 text-xs text-slate-500">
                      Appointment: {new Date(enc.appointment.startAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })} IST
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {enc.status === 'OPEN' && (
                    <button
                      type="button"
                      disabled={startMut.isPending}
                      onClick={() => startMut.mutate()}
                      className="rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                    >
                      Start Consultation
                    </button>
                  )}
                  {enc.status === 'IN_PROGRESS' && (
                    <button
                      type="button"
                      disabled={completeMut.isPending || !notesDraft.trim()}
                      title={!notesDraft.trim() ? 'Save clinical notes before completing consultation' : undefined}
                      onClick={() => completeMut.mutate()}
                      className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      {completeMut.isPending ? 'Completing...' : 'Complete Consultation'}
                    </button>
                  )}
                </div>
              </div>

              {(draftRxCount > 0 || pendingLabCount > 0) && enc.status === 'IN_PROGRESS' && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-800">
                  Notice: {draftRxCount > 0 ? `${draftRxCount} draft prescription(s) unissued. ` : ''}
                  {pendingLabCount > 0 ? `${pendingLabCount} pending laboratory order(s) (preserved after completion).` : ''}
                </div>
              )}

              <div className="flex flex-wrap gap-2 border-b border-slate-100 pb-3">
                {(
                  [
                    ['overview', 'Overview'],
                    ['vitals', `Vitals (${enc.vitals.length})`],
                    ['notes', 'Clinical Notes & Diagnosis'],
                    ['rx', `Prescriptions (${enc.prescriptions.length})`],
                    ['labs', `Laboratory Tests (${enc.labOrders.length})`],
                    ['history', 'History']
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveTab(key)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      activeTab === key ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {activeTab === 'overview' && (
                <div className="grid gap-3 sm:grid-cols-3 text-sm">
                  <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">Care Relationship</p>
                    <p className="mt-1 font-semibold">{enc.patient.careAssignments?.map((c) => c.role.replace(/_/g, ' ')).join(', ') || 'Consulting Doctor'}</p>
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">Latest Vitals</p>
                    <p className="mt-1 font-semibold">
                      {enc.vitals[0]
                        ? `${enc.vitals[0].temperatureCelsius ?? '—'}°C • BP ${enc.vitals[0].systolicBp ?? '—'}/${enc.vitals[0].diastolicBp ?? '—'}`
                        : 'No vitals recorded yet'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">Orders & Rx</p>
                    <p className="mt-1 font-semibold">{enc.prescriptions.length} Rx • {enc.labOrders.length} Lab Orders</p>
                  </div>
                </div>
              )}

              {activeTab === 'vitals' && (
                <div className="space-y-2">
                  {enc.vitals.length === 0 ? (
                    <EmptyState title="No vitals recorded yet" description="Nurses can claim this consultation and record vitals." />
                  ) : (
                    enc.vitals.map((v) => (
                      <div key={v.id} className="rounded-lg border border-slate-200 p-3 text-xs space-y-1">
                        <div>
                          Temp: <strong>{v.temperatureCelsius ?? '—'} °C</strong> • BP: <strong>{v.systolicBp ?? '—'}/{v.diastolicBp ?? '—'} mmHg</strong> • HR: <strong>{v.heartRateBpm ?? '—'} bpm</strong> • SpO2: <strong>{v.spo2Percent ?? '—'}%</strong>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Recorded by{' '}
                          <span className="font-medium text-slate-700">
                            {v.recordedByStaff ? `${v.recordedByStaff.firstName} ${v.recordedByStaff.lastName}` : 'Nursing Staff'}
                          </span>
                          {' • '}
                          {new Date(v.recordedAt).toLocaleString('en-IN', {
                            timeZone: 'Asia/Kolkata',
                            dateStyle: 'medium',
                            timeStyle: 'short'
                          })}{' '}
                          IST
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {activeTab === 'notes' && (
                <div className="space-y-4">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Clinical Notes</label>
                    <textarea
                      rows={3}
                      disabled={!isEditable}
                      value={notesDraft}
                      onChange={(e) => setNotesDraft(e.target.value)}
                      placeholder="Enter synthetic clinical examination findings and consultation notes..."
                      className="w-full rounded-lg border border-slate-300 p-2.5 text-sm disabled:bg-slate-50"
                    />
                    {isEditable && (
                      <button
                        type="button"
                        disabled={notesMut.isPending || !notesDraft.trim()}
                        onClick={() => notesMut.mutate()}
                        className="mt-2 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                      >
                        {notesMut.isPending ? 'Saving...' : 'Save Clinical Notes'}
                      </button>
                    )}
                  </div>
                  <div className="border-t border-slate-100 pt-3 space-y-2">
                    <label className="block text-xs font-semibold text-slate-700">Diagnoses</label>
                    {enc.diagnoses.map((d) => (
                      <div key={d.id} className="rounded border border-slate-200 px-3 py-1.5 text-xs">
                        <strong>{d.icd10Code}</strong> — {d.description}
                      </div>
                    ))}
                    {isEditable && (
                      <div className="flex flex-wrap gap-2">
                        <input value={diagCode} onChange={(e) => setDiagCode(e.target.value)} placeholder="ICD-10 code (e.g., J06.9)" className="w-36 rounded border border-slate-300 px-2.5 py-1.5 text-xs" />
                        <input value={diagDesc} onChange={(e) => setDiagDesc(e.target.value)} placeholder="Diagnosis description" className="flex-1 rounded border border-slate-300 px-2.5 py-1.5 text-xs" />
                        <button
                          type="button"
                          disabled={diagMut.isPending || !diagCode.trim() || !diagDesc.trim()}
                          onClick={() => diagMut.mutate()}
                          className="rounded bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                        >
                          Add Diagnosis
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'rx' && (
                <div className="space-y-4">
                  {isEditable && (
                    <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">Medication Name</label>
                        <input value={medName} onChange={(e) => setMedName(e.target.value)} placeholder="Enter synthetic medication" className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">Dosage</label>
                        <input value={medDosage} onChange={(e) => setMedDosage(e.target.value)} placeholder="e.g., 500 mg" className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">Frequency</label>
                        <input value={medFreq} onChange={(e) => setMedFreq(e.target.value)} placeholder="e.g., Twice daily" className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">Route</label>
                        <input value={medRoute} onChange={(e) => setMedRoute(e.target.value)} placeholder="e.g., Oral" className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">Duration (Days)</label>
                        <input type="number" min={1} max={365} value={medDays} onChange={(e) => setMedDays(e.target.value)} className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">Quantity</label>
                        <input type="number" min={1} max={1000} value={medQty} onChange={(e) => setMedQty(e.target.value)} className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-xs font-semibold text-slate-700">Instructions</label>
                        <input value={medNotes} onChange={(e) => setMedNotes(e.target.value)} placeholder="Optional patient instructions" className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
                      </div>
                      <div className="flex items-end">
                        <button
                          type="button"
                          disabled={rxMut.isPending || !medName.trim() || !medDosage.trim() || !medFreq.trim()}
                          onClick={() => rxMut.mutate()}
                          className="w-full rounded bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                        >
                          {rxMut.isPending ? 'Saving...' : 'Add Draft Prescription'}
                        </button>
                      </div>
                    </div>
                  )}
                  <div className="space-y-2">
                    {enc.prescriptions.map((rx) => (
                      <div key={rx.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-xs">
                        <div>{rx.items.map((i) => `${i.medicationName} (${i.dosage}, ${i.frequency}, ${i.durationDays}d)`).join('; ')}</div>
                        <div className="flex items-center gap-2">
                          <StatusBadge status={rx.status} />
                          {rx.status === 'DRAFT' && (
                            <button type="button" disabled={issueRxMut.isPending} onClick={() => issueRxMut.mutate(rx.id)} className="rounded bg-emerald-700 px-2.5 py-1 font-semibold text-white">
                              Issue
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeTab === 'labs' && (
                <div className="space-y-4">
                  {isEditable && (
                    <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <select value={labTestId || labTests.data?.items[0]?.id || ''} onChange={(e) => setLabTestId(e.target.value)} className="flex-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs">
                        {(labTests.data?.items ?? []).map((t) => (
                          <option key={t.id} value={t.id}>{t.name} ({t.code})</option>
                        ))}
                      </select>
                      <select value={labPriority} onChange={(e) => setLabPriority(e.target.value as 'ROUTINE' | 'URGENT')} className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs">
                        <option value="ROUTINE">ROUTINE</option>
                        <option value="URGENT">URGENT</option>
                      </select>
                      <button type="button" disabled={labMut.isPending} onClick={() => labMut.mutate()} className="rounded bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white">
                        {labMut.isPending ? 'Ordering...' : 'Order Lab Test'}
                      </button>
                    </div>
                  )}
                  <div className="space-y-2">
                    {enc.labOrders.map((o) => (
                      <div key={o.id} className="rounded-lg border border-slate-200 p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">{o.labTest.name} ({o.labTest.code}) • {o.priority}</span>
                          <StatusBadge status={o.status} />
                        </div>
                        {o.results.filter((r) => r.publishedAt).map((r) => (
                          <p key={r.id} className="text-emerald-800">
                            Published Result: <strong>{r.resultValue} {r.unit}</strong> (Ref: {o.labTest.referenceRange})
                          </p>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeTab === 'history' && (
                <div className="text-xs text-slate-600 space-y-2">
                  <p><strong>Clinical Notes:</strong> {enc.clinicalNotes || 'None saved yet.'}</p>
                  <p><strong>Diagnoses:</strong> {enc.diagnoses.length}</p>
                  <p><strong>Prescriptions:</strong> {enc.prescriptions.length}</p>
                  <p><strong>Lab Orders:</strong> {enc.labOrders.length}</p>
                </div>
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

type RxRow = {
  medicationName: string;
  dosage: string;
  frequency: string;
  route: string;
  durationDays: string;
  quantity: string;
  instructions: string;
};

const EMPTY_RX_ROW = (): RxRow => ({
  medicationName: '',
  dosage: '',
  frequency: '',
  route: 'Oral',
  durationDays: '7',
  quantity: '7',
  instructions: ''
});

export function DoctorPrescriptionsView() {
  const qc = useQueryClient();
  const [encId, setEncId] = useState('');
  const [rows, setRows] = useState<RxRow[]>([EMPTY_RX_ROW()]);
  const [notes, setNotes] = useState('');
  const [searchPatient, setSearchPatient] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const encounters = useQuery({
    queryKey: ['doc', 'encounters-for-rx'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          status: string;
          startedAt: string;
          chiefComplaint: string;
          patient: { firstName: string; lastName: string; mrn: string };
        }>;
      }>('/encounters?limit=50')
  });
  const rxList = useQuery({
    queryKey: ['doc', 'rx-list'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          status: string;
          notes?: string | null;
          createdAt: string;
          issuedAt?: string | null;
          encounter?: {
            id: string;
            chiefComplaint: string;
            startedAt: string;
            patient: { firstName: string; lastName: string; mrn: string };
          };
          provider?: {
            specialty: string;
            department?: { name: string };
            staff?: { firstName: string; lastName: string };
          };
          items: Array<{
            id: string;
            medicationName: string;
            dosage: string;
            route?: string;
            frequency: string;
            durationDays: number;
            quantity: number;
            instructions?: string | null;
          }>;
        }>;
      }>('/prescriptions?limit=50')
  });

  const eligibleEncounters = (encounters.data?.items ?? []).filter((e) => e.status === 'OPEN' || e.status === 'IN_PROGRESS');
  const activeEnc = encId || eligibleEncounters[0]?.id || '';
  const allRowsValid = rows.length > 0 && rows.every((r) => r.medicationName.trim().length >= 2 && r.dosage.trim() && r.frequency.trim());

  const createMut = useMutation({
    mutationFn: async (andIssue: boolean) => {
      const created = await apiFetch<{ prescription: { id: string } }>('/prescriptions', {
        method: 'POST',
        body: JSON.stringify({
          encounterId: activeEnc,
          notes: notes.trim() || undefined,
          items: rows.map((r) => ({
            medicationName: r.medicationName.trim(),
            dosage: r.dosage.trim(),
            route: r.route.trim() || 'Oral',
            frequency: r.frequency.trim(),
            durationDays: Number(r.durationDays) || 7,
            quantity: Number(r.quantity) || Number(r.durationDays) || 7,
            instructions: r.instructions.trim() || undefined
          }))
        })
      });
      if (andIssue) {
        await apiFetch(`/prescriptions/${created.prescription.id}/issue`, { method: 'POST', body: JSON.stringify({}) });
      }
      return andIssue;
    },
    onSuccess: (issued) => {
      setRows([EMPTY_RX_ROW()]);
      setNotes('');
      setMsg({
        type: 'ok',
        text: issued ? 'Prescription saved and issued to patient.' : 'Grouped draft prescription saved.'
      });
      void qc.invalidateQueries({ queryKey: ['doc', 'rx-list'] });
    },
    onError: (e) => setMsg({ type: 'err', text: e instanceof ApiError ? e.message : 'Failed to save prescription' })
  });

  const issueMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/prescriptions/${id}/issue`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => {
      setMsg({ type: 'ok', text: 'Prescription issued and available to the patient.' });
      void qc.invalidateQueries({ queryKey: ['doc', 'rx-list'] });
    },
    onError: (e) => setMsg({ type: 'err', text: e instanceof ApiError ? e.message : 'Failed to issue prescription' })
  });

  const cancelMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/prescriptions/${id}/cancel`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => {
      setMsg({ type: 'ok', text: 'Prescription cancelled (audit record preserved).' });
      void qc.invalidateQueries({ queryKey: ['doc', 'rx-list'] });
    },
    onError: (e) => setMsg({ type: 'err', text: e instanceof ApiError ? e.message : 'Failed to cancel prescription' })
  });

  const filteredRx = (rxList.data?.items ?? []).filter((rx) => {
    const pName = `${rx.encounter?.patient?.firstName ?? ''} ${rx.encounter?.patient?.lastName ?? ''} ${rx.encounter?.patient?.mrn ?? ''}`.toLowerCase();
    if (searchPatient.trim() && !pName.includes(searchPatient.trim().toLowerCase())) return false;
    if (statusFilter && rx.status !== statusFilter) return false;
    if (dateFilter && !rx.createdAt.startsWith(dateFilter)) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Prescriptions" subtitle="Create grouped multi-medicine prescriptions linked to consultations." />
      {msg && (
        <p className={`rounded-xl border p-3 text-sm ${msg.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-700'}`}>
          {msg.text}
        </p>
      )}
      {eligibleEncounters.length === 0 ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          No active consultations available. Start or open a patient consultation before creating a prescription.
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex-1 min-w-[240px]">
              <label className="mb-1 block text-xs font-semibold text-slate-700">Consultation &amp; Patient</label>
              <select value={activeEnc} onChange={(e) => setEncId(e.target.value)} className="w-full rounded border border-slate-300 px-3 py-2 text-xs">
                {eligibleEncounters.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.patient.firstName} {e.patient.lastName} ({e.patient.mrn}) — {e.chiefComplaint}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => setRows((prev) => [...prev, EMPTY_RX_ROW()])}
              className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"
            >
              + Add Medicine
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-2 py-2">#</th>
                  <th className="px-2 py-2">Medicine Name</th>
                  <th className="px-2 py-2">Dosage &amp; Unit</th>
                  <th className="px-2 py-2">Frequency</th>
                  <th className="px-2 py-2">Route</th>
                  <th className="px-2 py-2">Days</th>
                  <th className="px-2 py-2">Qty</th>
                  <th className="px-2 py-2">Instructions</th>
                  <th className="px-2 py-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r, idx) => (
                  <tr key={idx}>
                    <td className="px-2 py-2 font-semibold text-slate-500">{idx + 1}</td>
                    <td className="px-1 py-2">
                      <input
                        value={r.medicationName}
                        onChange={(e) => setRows((p) => p.map((item, i) => (i === idx ? { ...item, medicationName: e.target.value } : item)))}
                        placeholder="e.g., Amoxicillin"
                        className="w-36 rounded border border-slate-300 px-2 py-1.5 text-xs"
                      />
                    </td>
                    <td className="px-1 py-2">
                      <input
                        value={r.dosage}
                        onChange={(e) => setRows((p) => p.map((item, i) => (i === idx ? { ...item, dosage: e.target.value } : item)))}
                        placeholder="e.g., 500 mg"
                        className="w-24 rounded border border-slate-300 px-2 py-1.5 text-xs"
                      />
                    </td>
                    <td className="px-1 py-2">
                      <input
                        value={r.frequency}
                        onChange={(e) => setRows((p) => p.map((item, i) => (i === idx ? { ...item, frequency: e.target.value } : item)))}
                        placeholder="Twice daily"
                        className="w-24 rounded border border-slate-300 px-2 py-1.5 text-xs"
                      />
                    </td>
                    <td className="px-1 py-2">
                      <input
                        value={r.route}
                        onChange={(e) => setRows((p) => p.map((item, i) => (i === idx ? { ...item, route: e.target.value } : item)))}
                        placeholder="Oral"
                        className="w-20 rounded border border-slate-300 px-2 py-1.5 text-xs"
                      />
                    </td>
                    <td className="px-1 py-2">
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={r.durationDays}
                        onChange={(e) => setRows((p) => p.map((item, i) => (i === idx ? { ...item, durationDays: e.target.value } : item)))}
                        className="w-16 rounded border border-slate-300 px-2 py-1.5 text-xs"
                      />
                    </td>
                    <td className="px-1 py-2">
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        value={r.quantity}
                        onChange={(e) => setRows((p) => p.map((item, i) => (i === idx ? { ...item, quantity: e.target.value } : item)))}
                        className="w-16 rounded border border-slate-300 px-2 py-1.5 text-xs"
                      />
                    </td>
                    <td className="px-1 py-2">
                      <input
                        value={r.instructions}
                        onChange={(e) => setRows((p) => p.map((item, i) => (i === idx ? { ...item, instructions: e.target.value } : item)))}
                        placeholder="After meals"
                        className="w-32 rounded border border-slate-300 px-2 py-1.5 text-xs"
                      />
                    </td>
                    <td className="px-1 py-2">
                      {rows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setRows((p) => p.filter((_, i) => i !== idx))}
                          className="rounded border border-rose-200 px-2 py-1 text-[11px] text-rose-700 hover:bg-rose-50"
                        >
                          Remove
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[220px]">
              <label className="mb-1 block text-xs font-semibold text-slate-700">Prescription Notes</label>
              <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="General prescription instructions" className="w-full rounded border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <button
              type="button"
              disabled={createMut.isPending || !activeEnc || !allRowsValid}
              onClick={() => createMut.mutate(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Save Draft
            </button>
            <button
              type="button"
              disabled={createMut.isPending || !activeEnc || !allRowsValid}
              onClick={() => createMut.mutate(true)}
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {createMut.isPending ? 'Saving...' : 'Issue Prescription'}
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <input
          value={searchPatient}
          onChange={(e) => setSearchPatient(e.target.value)}
          placeholder="Search patient name or MRN..."
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
        />
        <input type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs" />
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs">
          <option value="">All Statuses</option>
          <option value="DRAFT">DRAFT</option>
          <option value="ACTIVE">ACTIVE (Issued)</option>
          <option value="CANCELLED">CANCELLED</option>
        </select>
      </div>

      {filteredRx.length === 0 ? (
        <EmptyState title="No matching prescriptions" description="Create a draft prescription above or adjust filters." />
      ) : (
        <div className="space-y-4">
          {filteredRx.map((rx) => (
            <div key={rx.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <p className="font-semibold text-slate-900">
                    {rx.encounter?.patient ? `${rx.encounter.patient.firstName} ${rx.encounter.patient.lastName} (${rx.encounter.patient.mrn})` : 'Patient'}
                  </p>
                  <p className="text-xs text-slate-500">
                    Rx ID: <span className="font-mono">{rx.id.slice(0, 8)}</span> • Consultation: {rx.encounter?.chiefComplaint ?? '—'} (
                    {rx.encounter?.startedAt ? new Date(rx.encounter.startedAt).toLocaleDateString('en-IN') : rx.createdAt.slice(0, 10)})
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={rx.status} />
                  {rx.status === 'DRAFT' && (
                    <button type="button" disabled={issueMut.isPending} onClick={() => issueMut.mutate(rx.id)} className="rounded bg-emerald-700 px-3 py-1 text-xs font-semibold text-white">
                      Issue
                    </button>
                  )}
                  {(rx.status === 'DRAFT' || rx.status === 'ACTIVE') && (
                    <button type="button" disabled={cancelMut.isPending} onClick={() => cancelMut.mutate(rx.id)} className="rounded border border-rose-300 px-2.5 py-1 text-xs text-rose-700 hover:bg-rose-50">
                      Cancel
                    </button>
                  )}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-2 py-1.5">#</th>
                      <th className="px-2 py-1.5">Medication</th>
                      <th className="px-2 py-1.5">Dosage</th>
                      <th className="px-2 py-1.5">Frequency</th>
                      <th className="px-2 py-1.5">Route</th>
                      <th className="px-2 py-1.5">Duration</th>
                      <th className="px-2 py-1.5">Qty</th>
                      <th className="px-2 py-1.5">Instructions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rx.items.map((item, idx) => (
                      <tr key={item.id}>
                        <td className="px-2 py-1.5 font-medium text-slate-500">{idx + 1}</td>
                        <td className="px-2 py-1.5 font-medium text-slate-900">{item.medicationName}</td>
                        <td className="px-2 py-1.5">{item.dosage}</td>
                        <td className="px-2 py-1.5">{item.frequency}</td>
                        <td className="px-2 py-1.5">{item.route ?? 'Oral'}</td>
                        <td className="px-2 py-1.5">{item.durationDays} days</td>
                        <td className="px-2 py-1.5">{item.quantity}</td>
                        <td className="px-2 py-1.5 text-slate-600">{item.instructions ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}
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
    queryFn: () =>
      apiFetch<{
        items: Array<{ id: string; chiefComplaint: string; patient: { firstName: string; lastName: string; mrn: string } }>;
      }>('/encounters?limit=50')
  });
  const tests = useQuery({
    queryKey: ['lab-tests'],
    queryFn: () => apiFetch<{ items: Array<{ id: string; code: string; name: string }> }>('/lab-tests')
  });
  const orders = useQuery({
    queryKey: ['doc', 'lab-orders'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          status: string;
          priority: string;
          orderedAt: string;
          patient: { firstName: string; lastName: string; mrn: string };
          encounter?: { id: string; chiefComplaint: string; startedAt: string };
          orderedByProvider?: { department?: { name: string }; staff?: { firstName: string; lastName: string } };
          labTest: { name: string; code: string; referenceRange: string; unit: string };
          results: Array<{ resultValue: string; unit: string; isAbnormal: boolean; publishedAt: string | null }>;
        }>;
      }>('/lab-orders?limit=50')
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
      <PageHeader title="Laboratory Orders" subtitle="Track ordered tests, patient identifiers, and published reports." />
      {msg && <p className="mb-4 rounded-lg bg-slate-100 p-3 text-sm">{msg}</p>}
      <div className="mb-6 flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <select value={activeEnc} onChange={(e) => setEncId(e.target.value)} className="rounded border border-slate-300 px-3 py-2 text-sm">
          {(encounters.data?.items ?? []).map((e) => (
            <option key={e.id} value={e.id}>{e.patient.firstName} {e.patient.lastName} ({e.patient.mrn}) — {e.chiefComplaint}</option>
          ))}
        </select>
        <select value={activeTest} onChange={(e) => setTestId(e.target.value)} className="rounded border border-slate-300 px-3 py-2 text-sm">
          {(tests.data?.items ?? []).map((t) => (
            <option key={t.id} value={t.id}>{t.name} ({t.code})</option>
          ))}
        </select>
        <button type="button" disabled={orderMut.isPending || !activeEnc} onClick={() => orderMut.mutate()} className="rounded bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          Order Lab Test
        </button>
      </div>
      <div className="space-y-3">
        {(orders.data?.items ?? []).map((o) => (
          <div key={o.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-slate-900">{o.labTest.name} ({o.labTest.code})</p>
                <p className="text-xs text-slate-600">
                  Patient: {o.patient.firstName} {o.patient.lastName} ({o.patient.mrn}) • Order ID: <span className="font-mono">{o.id.slice(0, 8)}</span>
                </p>
                <p className="text-xs text-slate-500">
                  Ordered: {new Date(o.orderedAt).toLocaleDateString('en-IN')} • Consultation: {o.encounter?.chiefComplaint ?? '—'}
                  {o.orderedByProvider?.department ? ` • Dept: ${o.orderedByProvider.department.name}` : ''}
                </p>
              </div>
              <StatusBadge status={o.status} />
            </div>
            {o.results.length > 0 && (
              <p className="text-xs font-medium text-emerald-800">
                Result: {o.results[0].resultValue} {o.results[0].unit} (Ref: {o.labTest.referenceRange} {o.labTest.unit})
                {o.results[0].publishedAt ? ` • Published ${new Date(o.results[0].publishedAt).toLocaleDateString('en-IN')}` : ''}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
