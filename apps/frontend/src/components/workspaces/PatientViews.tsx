'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import React, { useState } from 'react';
import { ApiError, apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import {
  EmptyState,
  ErrorBanner,
  formatMinorCurrency,
  LoadingSkeleton,
  MetricCard,
  PageHeader,
  StatusBadge
} from '../UiPrimitives';

export function PatientOverview() {
  const { user } = useAuth();
  const appts = useQuery({
    queryKey: ['patient', 'appointments'],
    queryFn: () => apiFetch<{ items: Array<{ id: string; status: string; startAt: string }> }>('/appointments?limit=20')
  });
  const consents = useQuery({
    queryKey: ['patient', 'consents'],
    queryFn: () => apiFetch<{ items: Array<{ id: string; status: string }> }>('/consents?limit=20')
  });
  const notifs = useQuery({
    queryKey: ['patient', 'notifications'],
    queryFn: () => apiFetch<{ unreadCount: number; items: Array<{ id: string }> }>('/notifications?limit=10')
  });
  const invoices = useQuery({
    queryKey: ['patient', 'invoices'],
    queryFn: () => apiFetch<{ items: Array<{ id: string; balanceCents: number; currency: string }> }>('/invoices?limit=20')
  });

  const activeConsents = (consents.data?.items ?? []).filter((c) => c.status === 'GRANTED').length;

  return (
    <div>
      <PageHeader
        title={`Welcome, ${user?.patient?.firstName ?? 'Patient'}`}
        subtitle={`MRN: ${user?.patient?.mrn ?? '—'} • Synthetic Patient Portal`}
        action={
          <Link
            href="/patient/appointments/book"
            className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
          >
            Book Appointment
          </Link>
        }
      />

      {appts.isLoading ? (
        <LoadingSkeleton rows={2} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="Appointments" value={appts.data?.items.length ?? 0} hint="Your scheduled & past visits" />
          <MetricCard label="Active Consents" value={activeConsents} hint="Granted clinical sharing" />
          <MetricCard label="Unread Notifications" value={notifs.data?.unreadCount ?? 0} hint="In-app alerts" />
          <MetricCard label="Invoices" value={invoices.data?.items.length ?? 0} hint="Simulated billing records" />
        </div>
      )}
    </div>
  );
}

const BLOOD_GROUP_OPTIONS = [
  { value: 'A+', label: 'A+' },
  { value: 'A-', label: 'A-' },
  { value: 'B+', label: 'B+' },
  { value: 'B-', label: 'B-' },
  { value: 'AB+', label: 'AB+' },
  { value: 'AB-', label: 'AB-' },
  { value: 'O+', label: 'O+' },
  { value: 'O-', label: 'O-' },
  { value: 'UNKNOWN', label: 'Unknown / Not specified' }
];

export function PatientProfileView() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState<'FEMALE' | 'MALE' | 'OTHER'>('FEMALE');
  const [address, setAddress] = useState('');
  const [bloodGroup, setBloodGroup] = useState('UNKNOWN');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');
  const [emergencyContactRelation, setEmergencyContactRelation] = useState('');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['patient', 'me'],
    queryFn: () =>
      apiFetch<{
        patient: {
          id: string;
          mrn: string;
          firstName: string;
          lastName: string;
          dateOfBirth: string;
          gender: string;
          phone?: string | null;
          address?: string | null;
          bloodGroup?: string | null;
          emergencyContactName?: string | null;
          emergencyContactPhone?: string | null;
          emergencyContactRelation?: string | null;
          user?: { email: string };
        };
      }>('/patients/me')
  });

  const startEditing = () => {
    if (!data) return;
    const p = data.patient;
    setFirstName(p.firstName);
    setLastName(p.lastName);
    setPhone(p.phone ?? '');
    setDateOfBirth(p.dateOfBirth.slice(0, 10));
    setGender((p.gender as 'FEMALE' | 'MALE' | 'OTHER') || 'FEMALE');
    setAddress(p.address ?? '');
    setBloodGroup(p.bloodGroup ?? 'UNKNOWN');
    setEmergencyContactName(p.emergencyContactName ?? '');
    setEmergencyContactPhone(p.emergencyContactPhone ?? '');
    setEmergencyContactRelation(p.emergencyContactRelation ?? '');
    setMsg(null);
    setEditing(true);
  };

  const updateMut = useMutation({
    mutationFn: () =>
      apiFetch(`/patients/${data!.patient.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          firstName,
          lastName,
          phone: phone || undefined,
          dateOfBirth: dateOfBirth || undefined,
          gender,
          address: address || undefined,
          bloodGroup,
          emergencyContactName: emergencyContactName || undefined,
          emergencyContactPhone: emergencyContactPhone || undefined,
          emergencyContactRelation: emergencyContactRelation || undefined
        })
      }),
    onSuccess: () => {
      setEditing(false);
      setMsg({ type: 'ok', text: 'Profile updated successfully.' });
      void qc.invalidateQueries({ queryKey: ['patient', 'me'] });
    },
    onError: (e) => setMsg({ type: 'err', text: e instanceof ApiError ? e.message : 'Failed to update profile.' })
  });

  if (isLoading) return <LoadingSkeleton rows={3} />;
  if (isError || !data) return <ErrorBanner message="Failed to load profile." onRetry={() => void refetch()} />;
  const p = data.patient;

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title="My Patient Profile"
        subtitle={`Medical Record Number: ${p.mrn}`}
        action={
          !editing ? (
            <button type="button" onClick={startEditing} className="mc-btn-primary px-4 py-2 text-sm">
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
        <div className="grid gap-6">
          <section className="mc-card p-6">
            <h2 className="font-heading text-base font-semibold text-[#0F172A]">Personal Information</h2>
            <div className="mt-4 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <div><p className="text-xs text-[#64748B]">First Name</p><p className="font-medium">{p.firstName}</p></div>
              <div><p className="text-xs text-[#64748B]">Last Name</p><p className="font-medium">{p.lastName}</p></div>
              <div><p className="text-xs text-[#64748B]">Email</p><p className="font-medium">{p.user?.email ?? '—'}</p></div>
              <div><p className="text-xs text-[#64748B]">Phone</p><p className="font-medium">{p.phone || '—'}</p></div>
              <div><p className="text-xs text-[#64748B]">Date of Birth</p><p className="font-medium">{p.dateOfBirth.slice(0, 10)}</p></div>
              <div><p className="text-xs text-[#64748B]">Gender</p><p className="font-medium">{p.gender}</p></div>
              <div className="sm:col-span-2 lg:col-span-3"><p className="text-xs text-[#64748B]">Address</p><p className="font-medium">{p.address || '—'}</p></div>
            </div>
          </section>

          <section className="mc-card p-6">
            <h2 className="font-heading text-base font-semibold text-[#0F172A]">Health Profile</h2>
            <div className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <p className="text-xs text-[#64748B]">Blood Group</p>
                <p className="mt-0.5 font-semibold text-[#2563EB]">
                  {BLOOD_GROUP_OPTIONS.find((b) => b.value === p.bloodGroup)?.label ?? p.bloodGroup ?? 'Unknown / Not specified'}
                </p>
              </div>
            </div>
          </section>

          <section className="mc-card p-6">
            <h2 className="font-heading text-base font-semibold text-[#0F172A]">Emergency Contact</h2>
            <div className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
              <div><p className="text-xs text-[#64748B]">Contact Name</p><p className="font-medium">{p.emergencyContactName || '—'}</p></div>
              <div><p className="text-xs text-[#64748B]">Contact Number</p><p className="font-medium">{p.emergencyContactPhone || '—'}</p></div>
              <div><p className="text-xs text-[#64748B]">Relationship</p><p className="font-medium">{p.emergencyContactRelation || '—'}</p></div>
            </div>
          </section>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateMut.mutate();
          }}
          className="space-y-6"
        >
          <section className="mc-card p-6">
            <h2 className="font-heading text-base font-semibold text-[#0F172A]">Personal Information</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-[#0F172A]">First Name *</label>
                <input required value={firstName} onChange={(e) => setFirstName(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-[#E2E8F0] px-3 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0F172A]">Last Name *</label>
                <input required value={lastName} onChange={(e) => setLastName(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-[#E2E8F0] px-3 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#64748B]">Email (Read-Only)</label>
                <input disabled value={p.user?.email ?? ''} className="mt-1 h-10 w-full rounded-xl border border-[#E2E8F0] bg-slate-50 px-3 text-sm text-[#64748B]" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0F172A]">Phone</label>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-[#E2E8F0] px-3 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0F172A]">Date of Birth *</label>
                <input required type="date" value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-[#E2E8F0] px-3 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0F172A]">Gender *</label>
                <select value={gender} onChange={(e) => setGender(e.target.value as 'FEMALE' | 'MALE' | 'OTHER')} className="mt-1 h-10 w-full rounded-xl border border-[#E2E8F0] px-3 text-sm">
                  <option value="FEMALE">Female</option>
                  <option value="MALE">Male</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-medium text-[#0F172A]">Address</label>
                <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Synthetic street address" className="mt-1 h-10 w-full rounded-xl border border-[#E2E8F0] px-3 text-sm" />
              </div>
            </div>
          </section>

          <section className="mc-card p-6">
            <h2 className="font-heading text-base font-semibold text-[#0F172A]">Health Profile</h2>
            <div className="mt-4 max-w-xs">
              <label htmlFor="bloodGroupSelect" className="block text-xs font-medium text-[#0F172A]">Blood Group</label>
              <select id="bloodGroupSelect" value={bloodGroup} onChange={(e) => setBloodGroup(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-[#E2E8F0] px-3 text-sm">
                {BLOOD_GROUP_OPTIONS.map((b) => (
                  <option key={b.value} value={b.value}>{b.label}</option>
                ))}
              </select>
            </div>
          </section>

          <section className="mc-card p-6">
            <h2 className="font-heading text-base font-semibold text-[#0F172A]">Emergency Contact</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-[#0F172A]">Contact Name</label>
                <input value={emergencyContactName} onChange={(e) => setEmergencyContactName(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-[#E2E8F0] px-3 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0F172A]">Contact Number</label>
                <input value={emergencyContactPhone} onChange={(e) => setEmergencyContactPhone(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-[#E2E8F0] px-3 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0F172A]">Relationship</label>
                <input value={emergencyContactRelation} onChange={(e) => setEmergencyContactRelation(e.target.value)} placeholder="Spouse / Parent / Sibling" className="mt-1 h-10 w-full rounded-xl border border-[#E2E8F0] px-3 text-sm" />
              </div>
            </div>
          </section>

          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setEditing(false)} className="rounded-xl border border-[#E2E8F0] bg-white px-5 py-2.5 text-sm font-medium text-[#64748B]">
              Cancel
            </button>
            <button type="submit" disabled={updateMut.isPending} className="mc-btn-primary px-5 py-2.5 text-sm">
              {updateMut.isPending ? 'Saving Changes...' : 'Save Changes'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export function PatientProvidersView() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['providers'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          specialty: string;
          consultationMinutes: number;
          timezone: string;
          department: { name: string };
          staff: { firstName: string; lastName: string };
        }>;
      }>('/providers?limit=50')
  });

  if (isLoading) return <LoadingSkeleton rows={4} />;
  if (isError) return <ErrorBanner message="Could not load providers." onRetry={() => void refetch()} />;

  return (
    <div>
      <PageHeader title="Synthetic Doctors & Departments" subtitle="Browse providers and book an available slot." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {(data?.items ?? []).map((p) => (
          <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold text-slate-900">Dr. {p.staff.firstName} {p.staff.lastName}</h2>
            <p className="text-sm text-teal-700">{p.specialty}</p>
            <p className="mt-1 text-xs text-slate-500">{p.department.name} • {p.consultationMinutes} min ({p.timezone})</p>
            <Link
              href={`/patient/appointments/book?providerId=${p.id}`}
              className="mt-4 inline-block rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              View Slots &amp; Book
            </Link>
          </div>
        ))}
      </div>
    </div>
  );
}

function formatIstTime12h(iso: string) {
  return new Date(iso).toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  });
}

function getTodayIsoIst(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

export function PatientBookAppointmentView() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [providerId, setProviderId] = useState('');
  const [date, setDate] = useState(getTodayIsoIst);
  const [reason, setReason] = useState('');
  const [selectedSlot, setSelectedSlot] = useState<{ startAt: string; endAt: string; localStart: string; localEnd: string } | null>(null);
  const [bookedSuccess, setBookedSuccess] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const providers = useQuery({
    queryKey: ['providers'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          specialty: string;
          consultationMinutes: number;
          department: { id: string; name: string };
          staff: { firstName: string; lastName: string };
          availabilities?: Array<{ dayOfWeek: number; startTime: string; endTime: string }>;
        }>;
      }>('/providers?limit=50')
  });

  const activeProviderId = providerId || providers.data?.items[0]?.id || '';
  const selectedProvider = (providers.data?.items ?? []).find((p) => p.id === activeProviderId);
  const availableDaysSet = new Set((selectedProvider?.availabilities ?? []).map((a) => a.dayOfWeek));
  const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const DAY_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  const upcomingDays = Array.from({ length: 14 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const iso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
    const dow = new Date(`${iso}T12:00:00+05:30`).getDay();
    return { iso, dow, label: d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short' }), available: availableDaysSet.size === 0 || availableDaysSet.has(dow) };
  });

  const slots = useQuery({
    queryKey: ['slots', activeProviderId, date],
    enabled: Boolean(activeProviderId && date),
    queryFn: () =>
      apiFetch<{
        consultationMinutes?: number;
        isOnLeave?: boolean;
        leaveReason?: string | null;
        slots: Array<{ startAt: string; endAt: string; localStart: string; localEnd: string; timezone: string }>;
      }>(`/providers/${activeProviderId}/slots?date=${date}&tz=Asia/Kolkata`)
  });

  const bookMut = useMutation({
    mutationFn: (slot: { startAt: string; endAt: string }) =>
      apiFetch('/appointments', {
        method: 'POST',
        body: JSON.stringify({
          providerId: activeProviderId,
          startAt: slot.startAt,
          endAt: slot.endAt,
          reason: reason.trim()
        })
      }),
    onSuccess: () => {
      setSelectedSlot(null);
      setBookedSuccess(true);
      setFeedback({ type: 'ok', text: 'Appointment confirmed! Your booking has been scheduled.' });
      void qc.invalidateQueries({ queryKey: ['slots'] });
      void qc.invalidateQueries({ queryKey: ['patient', 'appointments'] });
    },
    onError: (err) => {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'This slot is no longer available. Please choose another time.'
      });
      void qc.invalidateQueries({ queryKey: ['slots'] });
    }
  });

  const durationMins = slots.data?.consultationMinutes ?? selectedProvider?.consultationMinutes ?? 30;
  const patientName = user?.patient ? `${user.patient.firstName} ${user.patient.lastName}` : 'Patient';
  const selectedDayOfWeek = date ? DAY_FULL[new Date(`${date}T12:00:00+05:30`).getDay()] : '';

  return (
    <div className="space-y-6">
      <PageHeader title="Book Appointment" subtitle="Select a doctor, choose an available date and time (IST), and confirm your visit." />
      {feedback && (
        <div
          role="alert"
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <span>{feedback.text}</span>
          {bookedSuccess && (
            <div className="flex gap-2">
              <Link href="/patient/appointments" className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white">
                View My Appointments
              </Link>
              <button
                type="button"
                onClick={() => {
                  setBookedSuccess(false);
                  setFeedback(null);
                  setReason('');
                }}
                className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800"
              >
                Book Another
              </button>
            </div>
          )}
        </div>
      )}

      <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-3">
        <div>
          <label htmlFor="bookProvider" className="block text-xs font-semibold text-slate-700">1. Select Doctor</label>
          <select
            id="bookProvider"
            value={activeProviderId}
            onChange={(e) => {
              setProviderId(e.target.value);
              setSelectedSlot(null);
            }}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {(providers.data?.items ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                Dr. {p.staff.firstName} {p.staff.lastName} — {p.specialty} ({p.department.name})
              </option>
            ))}
          </select>
          {selectedProvider && (
            <p className="mt-1.5 text-xs text-slate-500">
              Available:{' '}
              {availableDaysSet.size > 0
                ? Array.from(availableDaysSet).map((d) => DAY_SHORT[d]).join(', ')
                : 'No weekly hours configured'}{' '}
              • {durationMins} min consultation
            </p>
          )}
        </div>
        <div>
          <label htmlFor="bookDate" className="block text-xs font-semibold text-slate-700">2. Select Date</label>
          <input
            id="bookDate"
            type="date"
            min={getTodayIsoIst()}
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setSelectedSlot(null);
            }}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor="bookReason" className="block text-xs font-semibold text-slate-700">Reason for Visit</label>
          <input
            id="bookReason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g., Routine cardiac checkup"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <p className="mb-2 text-xs font-semibold text-slate-600">Upcoming Dates (Next 14 Days)</p>
        <div className="flex flex-wrap gap-2">
          {upcomingDays.map((d) => (
            <button
              key={d.iso}
              type="button"
              disabled={!d.available}
              onClick={() => {
                setDate(d.iso);
                setSelectedSlot(null);
              }}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                date === d.iso
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : d.available
                  ? 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300'
                  : 'cursor-not-allowed border-slate-100 bg-slate-50 text-slate-300 line-through'
              }`}
            >
              {DAY_SHORT[d.dow]} {d.label}
            </button>
          ))}
        </div>
      </div>

      {slots.isLoading ? (
        <LoadingSkeleton rows={3} />
      ) : slots.data?.isOnLeave ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800 space-y-2">
          <p className="font-semibold">Doctor is unavailable on {date}</p>
          <p className="text-xs">{slots.data.leaveReason ? `Note: ${slots.data.leaveReason}` : 'Please select another available date or join the waiting list.'}</p>
          <Link href="/patient/waitlist" className="inline-block rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white">
            Join Waiting List
          </Link>
        </div>
      ) : (slots.data?.slots ?? []).length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center space-y-3">
          <EmptyState title="No available slots on this date" description="Try another available weekday or join the waiting list." />
          <Link href="/patient/waitlist" className="inline-block rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100">
            Join Waiting List
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs font-semibold text-slate-600">3. Select an Available Time Slot ({durationMins} min • IST)</p>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {slots.data!.slots.map((s) => {
              const isSelected = selectedSlot?.startAt === s.startAt;
              return (
                <button
                  key={s.startAt}
                  type="button"
                  onClick={() => setSelectedSlot(s)}
                  className={`rounded-xl border p-3.5 text-left text-sm transition ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50 ring-2 ring-blue-200'
                      : 'border-slate-200 bg-white hover:border-teal-600 hover:bg-teal-50'
                  }`}
                >
                  <div className="font-semibold text-slate-900">
                    {formatIstTime12h(s.startAt)} – {formatIstTime12h(s.endAt)}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">{durationMins} min • IST</div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {selectedSlot && selectedProvider && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Confirm Appointment</h3>
            <div className="space-y-2 rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs text-slate-700">
              <p><strong>Patient:</strong> {patientName}</p>
              <p><strong>Doctor:</strong> Dr. {selectedProvider.staff.firstName} {selectedProvider.staff.lastName}</p>
              <p><strong>Specialization &amp; Department:</strong> {selectedProvider.specialty} ({selectedProvider.department.name})</p>
              <p><strong>Date:</strong> {date} ({selectedDayOfWeek})</p>
              <p><strong>Time:</strong> {formatIstTime12h(selectedSlot.startAt)} – {formatIstTime12h(selectedSlot.endAt)} IST ({durationMins} min)</p>
              <div>
                <label htmlFor="modalReason" className="mb-1 block font-semibold text-slate-700">Reason for Visit</label>
                <input
                  id="modalReason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Enter reason for visit (min 2 chars)"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={bookMut.isPending}
                onClick={() => setSelectedSlot(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={bookMut.isPending || reason.trim().length < 2}
                onClick={() => bookMut.mutate(selectedSlot)}
                className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {bookMut.isPending ? 'Confirming...' : 'Confirm Appointment'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function PatientAppointmentsView() {
  const qc = useQueryClient();
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['patient', 'appointments'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          startAt: string;
          endAt: string;
          status: string;
          reason: string;
          provider: { specialty: string; staff: { firstName: string; lastName: string } };
        }>;
      }>('/appointments?limit=50')
  });

  const cancelMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/appointments/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled by patient' })
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['patient', 'appointments'] }),
    onError: (e) => setErrMsg(e instanceof ApiError ? e.message : 'Cancel failed')
  });

  if (isLoading) return <LoadingSkeleton rows={4} />;
  if (isError) return <ErrorBanner message="Could not load appointments." onRetry={() => void refetch()} />;

  return (
    <div>
      <PageHeader
        title="My Appointments"
        action={
          <Link href="/patient/appointments/book" className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white">
            Book New
          </Link>
        }
      />
      {errMsg && <ErrorBanner message={errMsg} />}
      {(data?.items ?? []).length === 0 ? (
        <EmptyState title="No appointments yet" />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Doctor</th>
                <th className="px-4 py-3">Start (UTC)</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data!.items.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-3 font-medium">Dr. {a.provider.staff.firstName} {a.provider.staff.lastName}</td>
                  <td className="px-4 py-3">{new Date(a.startAt).toISOString().replace('T', ' ').slice(0, 16)}</td>
                  <td className="px-4 py-3">{a.reason}</td>
                  <td className="px-4 py-3"><StatusBadge status={a.status} /></td>
                  <td className="px-4 py-3">
                    {(a.status === 'SCHEDULED' || a.status === 'CONFIRMED') && (
                      <button
                        type="button"
                        onClick={() => cancelMut.mutate(a.id)}
                        className="rounded border border-rose-300 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                      >
                        Cancel
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function PatientWaitlistView() {
  const qc = useQueryClient();
  const [providerId, setProviderId] = useState('');
  const [date, setDate] = useState('2027-02-20');
  const [msg, setMsg] = useState<string | null>(null);

  const providers = useQuery({
    queryKey: ['providers'],
    queryFn: () => apiFetch<{ items: Array<{ id: string; staff: { firstName: string; lastName: string } }> }>('/providers?limit=50')
  });
  const waitlist = useQuery({
    queryKey: ['patient', 'waitlist'],
    queryFn: () =>
      apiFetch<{ items: Array<{ id: string; status: string; preferredStart: string; provider: { staff: { firstName: string; lastName: string } } }> }>('/waitlist?limit=20')
  });

  const activeProv = providerId || providers.data?.items[0]?.id || '';

  const joinMut = useMutation({
    mutationFn: () =>
      apiFetch('/waitlist', {
        method: 'POST',
        body: JSON.stringify({
          providerId: activeProv,
          preferredStart: `${date}T04:30:00.000Z`,
          preferredEnd: `${date}T05:00:00.000Z`,
          notes: 'Synthetic waitlist request'
        })
      }),
    onSuccess: () => {
      setMsg('Added to waiting list.');
      void qc.invalidateQueries({ queryKey: ['patient', 'waitlist'] });
    },
    onError: (e) => setMsg(e instanceof ApiError ? e.message : 'Failed to join waitlist')
  });

  const acceptMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/waitlist/${id}/accept`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['patient', 'waitlist'] })
  });

  const cancelMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/waitlist/${id}/cancel`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['patient', 'waitlist'] })
  });

  return (
    <div>
      <PageHeader title="Appointment Waitlist" subtitle="FIFO queue for synthetic appointment openings." />
      {msg && <p className="mb-4 rounded-lg bg-slate-100 p-3 text-sm">{msg}</p>}
      <div className="mb-6 flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div>
          <label className="block text-xs font-medium text-slate-600">Doctor</label>
          <select value={activeProv} onChange={(e) => setProviderId(e.target.value)} className="mt-1 rounded-lg border border-slate-300 px-3 py-2 text-sm">
            {(providers.data?.items ?? []).map((p) => (
              <option key={p.id} value={p.id}>Dr. {p.staff.firstName} {p.staff.lastName}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600">Preferred Date</label>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <button type="button" onClick={() => joinMut.mutate()} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white">
          Join Waitlist
        </button>
      </div>

      <div className="space-y-3">
        {(waitlist.data?.items ?? []).map((w) => (
          <div key={w.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4">
            <div>
              <p className="font-medium">Dr. {w.provider.staff.firstName} {w.provider.staff.lastName}</p>
              <p className="text-xs text-slate-500">Preferred: {w.preferredStart.slice(0, 16)}</p>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={w.status} />
              {w.status === 'OFFERED' && (
                <button type="button" onClick={() => acceptMut.mutate(w.id)} className="rounded bg-teal-700 px-3 py-1 text-xs font-semibold text-white">
                  Accept Offer
                </button>
              )}
              {(w.status === 'WAITING' || w.status === 'OFFERED') && (
                <button type="button" onClick={() => cancelMut.mutate(w.id)} className="rounded border border-rose-300 px-3 py-1 text-xs text-rose-700">
                  Cancel
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PatientRecordsView() {
  const { user } = useAuth();
  const patientId = user?.patient?.id;
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['patient', 'clinical-summary', patientId],
    enabled: Boolean(patientId),
    queryFn: () =>
      apiFetch<{
        clinicalSummary: {
          encounters: Array<{
            id: string;
            status: string;
            chiefComplaint: string;
            startedAt: string;
            provider?: {
              specialty: string;
              department?: { name: string };
              staff?: { firstName: string; lastName: string };
            };
            diagnoses: Array<{ id: string; icd10Code: string; description: string }>;
            vitals: Array<{ id: string; temperatureCelsius?: number; heartRateBpm?: number; spo2Percent?: number }>;
          }>;
        };
      }>(`/patients/${patientId}/clinical-summary`)
  });

  if (isLoading) return <LoadingSkeleton rows={3} />;
  if (isError) return <ErrorBanner message="Could not load clinical records." onRetry={() => void refetch()} />;

  return (
    <div>
      <PageHeader title="My Clinical Records" subtitle="Synthetic consultations, diagnoses, and recorded vitals." />
      {(data?.clinicalSummary.encounters ?? []).length === 0 ? (
        <EmptyState title="No consultations recorded yet" />
      ) : (
        <div className="space-y-4">
          {data!.clinicalSummary.encounters.map((enc) => (
            <div key={enc.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-semibold text-slate-900">{enc.chiefComplaint}</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Consultation ID: <span className="font-mono">{enc.id.slice(0, 8)}</span> •{' '}
                    {new Date(enc.startedAt).toLocaleDateString('en-IN')}
                    {enc.provider?.staff ? ` • Dr. ${enc.provider.staff.firstName} ${enc.provider.staff.lastName}` : ''}
                    {enc.provider?.department ? ` (${enc.provider.department.name})` : ''}
                  </p>
                </div>
                <StatusBadge status={enc.status} />
              </div>
              {enc.diagnoses.length > 0 && (
                <div className="mt-3 text-sm">
                  <strong>Diagnoses:</strong> {enc.diagnoses.map((d) => `${d.icd10Code} (${d.description})`).join(', ')}
                </div>
              )}
              {enc.vitals.length > 0 && (
                <div className="mt-2 text-xs text-slate-600">
                  Latest Vitals: Temp {enc.vitals[0].temperatureCelsius ?? '—'}°C • HR {enc.vitals[0].heartRateBpm ?? '—'} bpm • SpO2 {enc.vitals[0].spo2Percent ?? '—'}%
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

type PatientRxItem = {
  id: string;
  status: string;
  notes?: string | null;
  issuedAt: string | null;
  createdAt: string;
  encounter?: { id: string; chiefComplaint: string; startedAt: string };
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
};

function printPrescriptionPdf(rx: PatientRxItem, patientName: string, mrn: string) {
  if (typeof window === 'undefined') return;
  const docName = rx.provider?.staff ? `Dr. ${rx.provider.staff.firstName} ${rx.provider.staff.lastName}` : 'Attending Physician';
  const rowsHtml = rx.items
    .map(
      (i, idx) =>
        `<tr><td>${idx + 1}</td><td>${i.medicationName}</td><td>${i.dosage}</td><td>${i.frequency}</td><td>${i.route ?? 'Oral'}</td><td>${i.durationDays} days</td><td>${i.quantity}</td><td>${i.instructions ?? '—'}</td></tr>`
    )
    .join('');
  const win = window.open('', '_blank', 'width=850,height=700');
  if (!win) return;
  win.document.write(`<!doctype html><html><head><title>MediCore Prescription ${rx.id.slice(0, 8)}</title><style>body{font-family:Arial,sans-serif;padding:28px;color:#0f172a}table{width:100%;border-collapse:collapse;margin-top:14px}th,td{border:1px solid #cbd5e1;padding:7px;font-size:12px;text-align:left}th{background:#f1f5f9}.muted{color:#475569;font-size:12px}</style></head><body><h2>MediCore — Prescription</h2><p class="muted">Educational Healthcare Simulation Platform (Synthetic Record)</p><hr/><p><strong>Patient:</strong> ${patientName} (${mrn})<br/><strong>Prescribing Doctor:</strong> ${docName} — ${rx.provider?.specialty ?? ''} (${rx.provider?.department?.name ?? 'General'})<br/><strong>Prescription ID:</strong> ${rx.id}<br/><strong>Issued Date:</strong> ${rx.issuedAt ? new Date(rx.issuedAt).toLocaleString('en-IN') : '—'}</p><table><thead><tr><th>#</th><th>Medicine</th><th>Dosage</th><th>Frequency</th><th>Route</th><th>Duration</th><th>Qty</th><th>Instructions</th></tr></thead><tbody>${rowsHtml}</tbody></table>${rx.notes ? `<p style="margin-top:12px"><strong>Notes:</strong> ${rx.notes}</p>` : ''}<script>window.onload=function(){window.print();}</script></body></html>`);
  win.document.close();
}

export function PatientPrescriptionsView() {
  const { user } = useAuth();
  const [selectedRx, setSelectedRx] = useState<PatientRxItem | null>(null);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['patient', 'prescriptions'],
    queryFn: () => apiFetch<{ items: PatientRxItem[] }>('/prescriptions?limit=50')
  });

  if (isLoading) return <LoadingSkeleton rows={3} />;
  if (isError) return <ErrorBanner message="Could not load prescriptions." onRetry={() => void refetch()} />;

  const patientName = user?.patient ? `${user.patient.firstName} ${user.patient.lastName}` : 'Patient';
  const mrn = user?.patient?.mrn ?? '';

  return (
    <div className="space-y-4">
      <PageHeader title="My Released Prescriptions" subtitle="Grouped by prescription with doctor identity and complete medication details." />
      {(data?.items ?? []).length === 0 ? (
        <EmptyState title="No released prescriptions" />
      ) : (
        <div className="space-y-4">
          {data!.items.map((rx) => (
            <div key={rx.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <p className="font-semibold text-slate-900">
                    {rx.provider?.staff ? `Dr. ${rx.provider.staff.firstName} ${rx.provider.staff.lastName}` : 'Prescribing Doctor'}
                    {rx.provider?.specialty ? ` • ${rx.provider.specialty}` : ''}
                    {rx.provider?.department ? ` (${rx.provider.department.name})` : ''}
                  </p>
                  <p className="text-xs text-slate-500">
                    Rx ID: <span className="font-mono">{rx.id.slice(0, 8)}</span> • Consultation:{' '}
                    {rx.encounter?.startedAt ? new Date(rx.encounter.startedAt).toLocaleDateString('en-IN') : '—'} • Issued:{' '}
                    {rx.issuedAt ? new Date(rx.issuedAt).toLocaleDateString('en-IN') : rx.createdAt.slice(0, 10)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={rx.status} />
                  <button
                    type="button"
                    onClick={() => setSelectedRx(selectedRx?.id === rx.id ? null : rx)}
                    className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {selectedRx?.id === rx.id ? 'Hide Details' : 'View Details'}
                  </button>
                  <button
                    type="button"
                    onClick={() => printPrescriptionPdf(rx, patientName, mrn)}
                    className="rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100"
                  >
                    Print / Download PDF
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-2 py-1.5">#</th>
                      <th className="px-2 py-1.5">Medicine</th>
                      <th className="px-2 py-1.5">Dosage</th>
                      <th className="px-2 py-1.5">Frequency</th>
                      <th className="px-2 py-1.5">Route</th>
                      <th className="px-2 py-1.5">Duration</th>
                      <th className="px-2 py-1.5">Qty</th>
                      <th className="px-2 py-1.5">Instructions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rx.items.map((i, idx) => (
                      <tr key={i.id}>
                        <td className="px-2 py-1.5 font-medium text-slate-500">{idx + 1}</td>
                        <td className="px-2 py-1.5 font-semibold text-slate-900">{i.medicationName}</td>
                        <td className="px-2 py-1.5">{i.dosage}</td>
                        <td className="px-2 py-1.5">{i.frequency}</td>
                        <td className="px-2 py-1.5">{i.route ?? 'Oral'}</td>
                        <td className="px-2 py-1.5">{i.durationDays} days</td>
                        <td className="px-2 py-1.5">{i.quantity}</td>
                        <td className="px-2 py-1.5 text-slate-600">{i.instructions ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {selectedRx?.id === rx.id && (
                <div className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
                  <p><strong>Full Prescription ID:</strong> <span className="font-mono">{rx.id}</span></p>
                  <p><strong>Consultation Reason:</strong> {rx.encounter?.chiefComplaint ?? '—'}</p>
                  {rx.notes && <p><strong>Doctor Notes:</strong> {rx.notes}</p>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function PatientLabResultsView() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['patient', 'lab-orders'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          status: string;
          orderedAt: string;
          encounter?: { chiefComplaint: string; startedAt: string };
          orderedByProvider?: { department?: { name: string }; staff?: { firstName: string; lastName: string } };
          labTest: { code: string; name: string; unit: string; referenceRange: string };
          results: Array<{ id: string; resultValue: string; unit: string; isAbnormal: boolean; publishedAt: string }>;
        }>;
      }>('/lab-orders?limit=50')
  });

  if (isLoading) return <LoadingSkeleton rows={3} />;
  if (isError) return <ErrorBanner message="Could not load lab results." onRetry={() => void refetch()} />;

  return (
    <div>
      <PageHeader title="My Laboratory Results" subtitle="Only verified and published synthetic results are shown." />
      {(data?.items ?? []).length === 0 ? (
        <EmptyState title="No laboratory orders" />
      ) : (
        <div className="space-y-4">
          {data!.items.map((o) => (
            <div key={o.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-slate-900">{o.labTest.name} ({o.labTest.code})</h2>
                  <p className="text-xs text-slate-500">
                    Order ID: <span className="font-mono">{o.id.slice(0, 8)}</span> • Ordered: {new Date(o.orderedAt).toLocaleDateString('en-IN')}
                    {o.orderedByProvider?.staff ? ` • Dr. ${o.orderedByProvider.staff.firstName} ${o.orderedByProvider.staff.lastName}` : ''}
                    {o.orderedByProvider?.department ? ` (${o.orderedByProvider.department.name})` : ''}
                  </p>
                </div>
                <StatusBadge status={o.status} />
              </div>
              <p className="mt-1 text-xs text-slate-500">Reference: {o.labTest.referenceRange} {o.labTest.unit}</p>
              {o.results.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">Result pending verification/publication.</p>
              ) : (
                o.results.map((r) => (
                  <p key={r.id} className="mt-2 text-sm font-medium text-slate-800">
                    Result: {r.resultValue} {r.unit} {r.isAbnormal ? '(Abnormal)' : '(Normal)'} • Published {new Date(r.publishedAt).toLocaleDateString('en-IN')}
                  </p>
                ))
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function PatientBillingView() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['patient', 'invoices'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          invoiceNumber: string;
          status: string;
          currency: string;
          totalCents: number;
          paidCents: number;
          balanceCents: number;
          payments: Array<{ id: string; amountCents: number; method: string; reference: string }>;
        }>;
      }>('/invoices?limit=50')
  });

  if (isLoading) return <LoadingSkeleton rows={3} />;
  if (isError) return <ErrorBanner message="Could not load billing." onRetry={() => void refetch()} />;

  return (
    <div>
      <PageHeader title="Simulated Billing & Invoices" subtitle="Educational simulation only — no real payments." />
      {(data?.items ?? []).length === 0 ? (
        <EmptyState title="No invoices found" />
      ) : (
        <div className="space-y-4">
          {data!.items.map((inv) => (
            <div key={inv.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">{inv.invoiceNumber}</h2>
                <StatusBadge status={inv.status} />
              </div>
              <div className="mt-2 flex flex-wrap gap-6 text-sm text-slate-700">
                <span>Total: <strong>{formatMinorCurrency(inv.totalCents, inv.currency)}</strong></span>
                <span>Paid: <strong>{formatMinorCurrency(inv.paidCents, inv.currency)}</strong></span>
                <span>Balance: <strong>{formatMinorCurrency(inv.balanceCents, inv.currency)}</strong></span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function PatientConsentsView() {
  const qc = useQueryClient();
  const [scope, setScope] = useState('FULL_CARE');
  const [purpose, setPurpose] = useState('Clinical care access');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['patient', 'consents'],
    queryFn: () =>
      apiFetch<{ items: Array<{ id: string; scope: string; status: string; purpose: string; effectiveAt: string }> }>('/consents?limit=50')
  });

  const grantMut = useMutation({
    mutationFn: () =>
      apiFetch('/consents', {
        method: 'POST',
        body: JSON.stringify({ scope, purpose })
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['patient', 'consents'] })
  });

  const revokeMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/consents/${id}/revoke`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['patient', 'consents'] })
  });

  if (isLoading) return <LoadingSkeleton rows={3} />;
  if (isError) return <ErrorBanner message="Could not load consents." onRetry={() => void refetch()} />;

  return (
    <div>
      <PageHeader title="Consent Management" subtitle="Grant or revoke clinical data access consents." />
      <div className="mb-6 flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div>
          <label className="block text-xs font-medium text-slate-600">Scope</label>
          <select value={scope} onChange={(e) => setScope(e.target.value)} className="mt-1 rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="FULL_CARE">FULL_CARE</option>
            <option value="CLINICAL_SUMMARY_READ">CLINICAL_SUMMARY_READ</option>
            <option value="LAB_RESULTS_READ">LAB_RESULTS_READ</option>
          </select>
        </div>
        <div className="flex-1">
          <label className="block text-xs font-medium text-slate-600">Purpose</label>
          <input value={purpose} onChange={(e) => setPurpose(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <button type="button" onClick={() => grantMut.mutate()} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white">
          Grant Consent
        </button>
      </div>

      <div className="space-y-3">
        {(data?.items ?? []).map((c) => (
          <div key={c.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4">
            <div>
              <p className="font-medium text-slate-900">{c.scope}</p>
              <p className="text-xs text-slate-500">{c.purpose} • Effective {c.effectiveAt.slice(0, 10)}</p>
            </div>
            <div className="flex items-center gap-3">
              <StatusBadge status={c.status} />
              {c.status === 'GRANTED' && (
                <button
                  type="button"
                  onClick={() => revokeMut.mutate(c.id)}
                  className="rounded border border-rose-300 px-3 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                >
                  Revoke
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PatientNotificationsView() {
  const qc = useQueryClient();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['patient', 'notifications'],
    queryFn: () =>
      apiFetch<{ items: Array<{ id: string; subject: string; bodyPreview: string; readAt: string | null; createdAt: string }> }>('/notifications?limit=50')
  });

  const readAllMut = useMutation({
    mutationFn: () => apiFetch('/notifications/read-all', { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['patient', 'notifications'] })
  });

  if (isLoading) return <LoadingSkeleton rows={3} />;
  if (isError) return <ErrorBanner message="Could not load notifications." onRetry={() => void refetch()} />;

  return (
    <div>
      <PageHeader
        title="In-App Notifications"
        action={
          <button type="button" onClick={() => readAllMut.mutate()} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium">
            Mark All Read
          </button>
        }
      />
      {(data?.items ?? []).length === 0 ? (
        <EmptyState title="No notifications" />
      ) : (
        <div className="space-y-2">
          {data!.items.map((n) => (
            <div key={n.id} className={`rounded-xl border p-4 ${n.readAt ? 'border-slate-200 bg-white' : 'border-teal-200 bg-teal-50/40'}`}>
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-slate-900">{n.subject}</h2>
                <span className="text-xs text-slate-500">{n.createdAt.slice(0, 16)}</span>
              </div>
              <p className="mt-1 text-sm text-slate-600">{n.bodyPreview}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
