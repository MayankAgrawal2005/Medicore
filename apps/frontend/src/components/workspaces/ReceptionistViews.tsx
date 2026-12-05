'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import React, { useState } from 'react';
import { ApiError, apiFetch } from '../../lib/api';
import {
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  MetricCard,
  PageHeader,
  StatusBadge
} from '../UiPrimitives';

export function ReceptionistOverview() {
  const patients = useQuery({
    queryKey: ['rec', 'patients'],
    queryFn: () => apiFetch<{ pagination: { total: number } }>('/patients?limit=1')
  });
  const appts = useQuery({
    queryKey: ['rec', 'appointments'],
    queryFn: () => apiFetch<{ items: Array<{ status: string }>; pagination: { total: number } }>('/appointments?limit=50')
  });
  const waitlist = useQuery({
    queryKey: ['rec', 'waitlist'],
    queryFn: () => apiFetch<{ items: Array<{ status: string }> }>('/waitlist?limit=50')
  });

  const waitingCount = (waitlist.data?.items ?? []).filter((w) => w.status === 'WAITING').length;
  const checkedInCount = (appts.data?.items ?? []).filter((a) => a.status === 'CHECKED_IN').length;

  return (
    <div>
      <PageHeader
        title="Receptionist Operations"
        subtitle="Patient registration, scheduling, check-in, and waitlist management."
        action={
          <Link href="/receptionist/patients/new" className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white">
            Register Patient
          </Link>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard label="Registered Patients" value={patients.data?.pagination.total ?? 0} />
        <MetricCard label="Total Appointments" value={appts.data?.pagination.total ?? 0} />
        <MetricCard label="Checked In" value={checkedInCount} />
        <MetricCard label="Waitlist Queue" value={waitingCount} />
      </div>
    </div>
  );
}

export function ReceptionistPatientsView() {
  const [search, setSearch] = useState('');
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['rec', 'patients-list', search],
    queryFn: () =>
      apiFetch<{
        items: Array<{ id: string; mrn: string; firstName: string; lastName: string; gender: string; dateOfBirth: string }>;
      }>(`/patients?limit=50&search=${encodeURIComponent(search)}`)
  });

  return (
    <div>
      <PageHeader
        title="Patient Demographic Directory"
        subtitle="Minimum registration fields only — clinical notes are restricted."
        action={
          <Link href="/receptionist/patients/new" className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white">
            New Patient
          </Link>
        }
      />
      <input
        placeholder="Search by name or MRN..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="mb-4 w-full max-w-sm rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
      />
      {isLoading ? (
        <LoadingSkeleton rows={3} />
      ) : isError ? (
        <ErrorBanner message="Failed to load patients." onRetry={() => void refetch()} />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">MRN</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">DOB</th>
                <th className="px-4 py-3">Gender</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.items ?? []).map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-mono text-xs">{p.mrn}</td>
                  <td className="px-4 py-3 font-medium">{p.firstName} {p.lastName}</td>
                  <td className="px-4 py-3">{p.dateOfBirth.slice(0, 10)}</td>
                  <td className="px-4 py-3">{p.gender}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function ReceptionistNewPatientView() {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    email: '',
    password: '',
    firstName: '',
    lastName: '',
    dateOfBirth: '1995-01-01',
    gender: 'FEMALE',
    phone: ''
  });
  const [msg, setMsg] = useState<string | null>(null);

  const mut = useMutation({
    mutationFn: () =>
      apiFetch('/patients', {
        method: 'POST',
        body: JSON.stringify(form)
      }),
    onSuccess: () => {
      setMsg('Synthetic patient registered successfully.');
      void qc.invalidateQueries({ queryKey: ['rec'] });
    },
    onError: (e) => setMsg(e instanceof ApiError ? e.message : 'Registration failed')
  });

  return (
    <div className="max-w-xl">
      <PageHeader title="Assisted Synthetic Patient Registration" />
      {msg && <p className="mb-4 rounded-lg bg-slate-100 p-3 text-sm">{msg}</p>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          mut.mutate();
        }}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <input required placeholder="First Name" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <input required placeholder="Last Name" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <input required type="email" placeholder="Synthetic Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        <input required type="password" placeholder="Temporary Password (min 10 chars)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        <div className="grid gap-4 sm:grid-cols-2">
          <input required type="date" value={form.dateOfBirth} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="FEMALE">FEMALE</option>
            <option value="MALE">MALE</option>
            <option value="OTHER">OTHER</option>
          </select>
        </div>
        <button type="submit" disabled={mut.isPending} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white">
          {mut.isPending ? 'Registering...' : 'Register Patient'}
        </button>
      </form>
    </div>
  );
}

export function ReceptionistSchedulesView() {
  const [providerId, setProviderId] = useState('');
  const [date, setDate] = useState('2027-02-15');
  const providers = useQuery({
    queryKey: ['providers'],
    queryFn: () => apiFetch<{ items: Array<{ id: string; specialty: string; timezone: string; staff: { firstName: string; lastName: string } }> }>('/providers?limit=50')
  });
  const activeId = providerId || providers.data?.items[0]?.id || '';
  const slots = useQuery({
    queryKey: ['rec', 'slots', activeId, date],
    enabled: Boolean(activeId),
    queryFn: () =>
      apiFetch<{ slots: Array<{ startAt: string; localStart: string }> }>(`/providers/${activeId}/slots?date=${date}&tz=Asia/Kolkata`)
  });

  return (
    <div>
      <PageHeader title="Provider Schedules & Available Slots" />
      <div className="mb-4 flex flex-wrap gap-3">
        <select value={activeId} onChange={(e) => setProviderId(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
          {(providers.data?.items ?? []).map((p) => (
            <option key={p.id} value={p.id}>Dr. {p.staff.firstName} {p.staff.lastName} ({p.specialty})</option>
          ))}
        </select>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
      </div>
      <div className="grid gap-2 sm:grid-cols-4">
        {(slots.data?.slots ?? []).map((s) => (
          <div key={s.startAt} className="rounded-lg border border-slate-200 bg-white p-3 text-sm">
            <div className="font-semibold">{s.localStart.slice(11, 16)} IST</div>
            <div className="text-xs text-slate-500">UTC {s.startAt.slice(11, 16)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ReceptionistAppointmentsView() {
  const qc = useQueryClient();
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<{ id: string; startAt: string; endAt: string } | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ['rec', 'appointments-full'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          startAt: string;
          endAt: string;
          status: string;
          reason: string;
          patient: { mrn: string; firstName: string; lastName: string };
          provider: { timezone: string; staff: { firstName: string; lastName: string } };
        }>;
      }>('/appointments?limit=50')
  });

  const actionMut = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'confirm' | 'check-in' | 'no-show' | 'cancel' }) =>
      apiFetch(`/appointments/${id}/${action}`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: (_res, vars) => {
      const label =
        vars.action === 'confirm'
          ? 'Appointment confirmed.'
          : vars.action === 'check-in'
          ? 'Patient checked in. Consultation and care access prepared.'
          : vars.action === 'no-show'
          ? 'Appointment marked as No Show.'
          : 'Appointment cancelled.';
      setFeedback({ type: 'ok', text: label });
      void qc.invalidateQueries({ queryKey: ['rec'] });
    },
    onError: (e) => setFeedback({ type: 'err', text: e instanceof ApiError ? e.message : 'Action failed' })
  });

  const rescheduleMut = useMutation({
    mutationFn: (payload: { id: string; startAt: string; endAt: string }) =>
      apiFetch(`/appointments/${payload.id}/reschedule`, {
        method: 'POST',
        body: JSON.stringify({
          startAt: new Date(payload.startAt).toISOString(),
          endAt: new Date(payload.endAt).toISOString()
        })
      }),
    onSuccess: () => {
      setRescheduleTarget(null);
      setFeedback({ type: 'ok', text: 'Appointment rescheduled successfully.' });
      void qc.invalidateQueries({ queryKey: ['rec'] });
    },
    onError: (e) => setFeedback({ type: 'err', text: e instanceof ApiError ? e.message : 'Reschedule failed' })
  });

  if (isLoading) return <LoadingSkeleton rows={4} />;

  return (
    <div>
      <PageHeader title="Appointment Desk" subtitle="Confirm bookings, check in arriving patients, reschedule, or mark no-shows." />
      {feedback && (
        <p className={`mb-4 rounded-xl border p-3 text-sm ${feedback.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-700'}`}>
          {feedback.text}
        </p>
      )}

      {rescheduleTarget && (
        <div className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border border-blue-200 bg-blue-50/50 p-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">New Start Time</label>
            <input
              type="datetime-local"
              value={rescheduleTarget.startAt}
              onChange={(e) => setRescheduleTarget({ ...rescheduleTarget, startAt: e.target.value })}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">New End Time</label>
            <input
              type="datetime-local"
              value={rescheduleTarget.endAt}
              onChange={(e) => setRescheduleTarget({ ...rescheduleTarget, endAt: e.target.value })}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
            />
          </div>
          <button
            type="button"
            disabled={rescheduleMut.isPending}
            onClick={() => rescheduleMut.mutate(rescheduleTarget)}
            className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {rescheduleMut.isPending ? 'Saving...' : 'Save Reschedule'}
          </button>
          <button
            type="button"
            onClick={() => setRescheduleTarget(null)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
          >
            Cancel
          </button>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Patient</th>
              <th className="px-4 py-3">Doctor</th>
              <th className="px-4 py-3">Appointment Time (IST)</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(data?.items ?? []).map((a) => (
              <tr key={a.id}>
                <td className="px-4 py-3">{a.patient.firstName} {a.patient.lastName} ({a.patient.mrn})</td>
                <td className="px-4 py-3">Dr. {a.provider.staff.firstName} {a.provider.staff.lastName}</td>
                <td className="px-4 py-3">
                  {new Date(a.startAt).toLocaleString('en-IN', {
                    timeZone: a.provider.timezone || 'Asia/Kolkata',
                    dateStyle: 'medium',
                    timeStyle: 'short'
                  })}
                </td>
                <td className="px-4 py-3"><StatusBadge status={a.status} /></td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1.5">
                    {a.status === 'SCHEDULED' && (
                      <button
                        type="button"
                        disabled={actionMut.isPending}
                        onClick={() => actionMut.mutate({ id: a.id, action: 'confirm' })}
                        className="rounded bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        Confirm
                      </button>
                    )}
                    {(a.status === 'SCHEDULED' || a.status === 'CONFIRMED') && (
                      <>
                        <button
                          type="button"
                          disabled={actionMut.isPending}
                          onClick={() => actionMut.mutate({ id: a.id, action: 'check-in' })}
                          className="rounded bg-teal-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                        >
                          Check In
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setRescheduleTarget({
                              id: a.id,
                              startAt: new Date(a.startAt).toISOString().slice(0, 16),
                              endAt: new Date(a.endAt).toISOString().slice(0, 16)
                            })
                          }
                          className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Reschedule
                        </button>
                        <button
                          type="button"
                          disabled={actionMut.isPending}
                          onClick={() => actionMut.mutate({ id: a.id, action: 'no-show' })}
                          className="rounded border border-amber-300 px-2.5 py-1 text-xs text-amber-800 hover:bg-amber-50 disabled:opacity-50"
                        >
                          No Show
                        </button>
                        <button
                          type="button"
                          disabled={actionMut.isPending}
                          onClick={() => actionMut.mutate({ id: a.id, action: 'cancel' })}
                          className="rounded border border-rose-300 px-2.5 py-1 text-xs text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                        >
                          Cancel
                        </button>
                      </>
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

export function ReceptionistWaitlistView() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['rec', 'waitlist-list'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          status: string;
          preferredStart: string;
          patient: { mrn: string; firstName: string; lastName: string };
          provider: { staff: { firstName: string; lastName: string } };
        }>;
      }>('/waitlist?limit=50')
  });

  const offerMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/waitlist/${id}/offer`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['rec', 'waitlist-list'] })
  });

  if (isLoading) return <LoadingSkeleton rows={3} />;
  return (
    <div>
      <PageHeader title="Waitlist Queue (FIFO)" />
      {(data?.items ?? []).length === 0 ? (
        <EmptyState title="Waitlist is empty" />
      ) : (
        <div className="space-y-3">
          {data!.items.map((w) => (
            <div key={w.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4">
              <div>
                <p className="font-medium">{w.patient.firstName} {w.patient.lastName} ({w.patient.mrn})</p>
                <p className="text-xs text-slate-500">Dr. {w.provider.staff.firstName} {w.provider.staff.lastName} • {w.preferredStart.slice(0, 16)}</p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={w.status} />
                {w.status === 'WAITING' && (
                  <button type="button" onClick={() => offerMut.mutate(w.id)} className="rounded bg-teal-700 px-3 py-1 text-xs font-semibold text-white">
                    Offer Slot
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
