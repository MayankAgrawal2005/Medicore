'use client';

import { AlertTriangle, Lock, RefreshCw } from 'lucide-react';
import React from 'react';

export function PageHeader({
  title,
  subtitle,
  action
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="font-heading text-2xl font-bold tracking-tight text-[#0F172A] sm:text-[1.65rem]">
          {title}
        </h1>
        {subtitle && <p className="mt-1 text-sm text-[#64748B]">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function MetricCard({
  label,
  value,
  hint
}: {
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <div className="mc-card group relative overflow-hidden p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-200">
      <div className="pointer-events-none absolute right-0 top-0 h-16 w-16 rounded-bl-3xl bg-gradient-to-bl from-blue-50/90 to-transparent" />
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#64748B]">
        {label}
      </p>
      <p className="font-heading mt-2 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-[#64748B]">{hint}</p>}
    </div>
  );
}

const STATUS_STYLES: Record<string, string> = {
  SCHEDULED: 'bg-blue-50 text-[#2563EB] border-blue-200',
  CONFIRMED: 'bg-teal-50 text-[#0D9488] border-teal-200',
  CHECKED_IN: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  IN_PROGRESS: 'bg-amber-50 text-amber-700 border-amber-200',
  COMPLETED: 'bg-emerald-50 text-[#16A34A] border-emerald-200',
  ACTIVE: 'bg-emerald-50 text-[#16A34A] border-emerald-200',
  GRANTED: 'bg-emerald-50 text-[#16A34A] border-emerald-200',
  PAID: 'bg-emerald-50 text-[#16A34A] border-emerald-200',
  SUCCEEDED: 'bg-emerald-50 text-[#16A34A] border-emerald-200',
  SENT: 'bg-emerald-50 text-[#16A34A] border-emerald-200',
  PUBLISHED: 'bg-emerald-50 text-[#16A34A] border-emerald-200',
  VERIFIED: 'bg-teal-50 text-[#0D9488] border-teal-200',
  ALLOW: 'bg-emerald-50 text-[#16A34A] border-emerald-200',
  ISSUED: 'bg-blue-50 text-[#2563EB] border-blue-200',
  PARTIALLY_PAID: 'bg-amber-50 text-amber-700 border-amber-200',
  DRAFT: 'bg-slate-100 text-[#64748B] border-[#E2E8F0]',
  WAITING: 'bg-amber-50 text-amber-700 border-amber-200',
  PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
  PENDING_ACTIVATION: 'bg-amber-50 text-amber-700 border-amber-200',
  PENDING_INVITATION: 'bg-amber-50 text-amber-700 border-amber-200',
  DELIVERY_UNCERTAIN: 'bg-amber-50 text-amber-700 border-amber-200',
  PROCESSING: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  OFFERED: 'bg-teal-50 text-[#0D9488] border-teal-200',
  ORDERED: 'bg-blue-50 text-[#2563EB] border-blue-200',
  COLLECTED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  CANCELLED: 'bg-rose-50 text-[#DC2626] border-rose-200',
  REVOKED: 'bg-rose-50 text-[#DC2626] border-rose-200',
  DENY: 'bg-rose-50 text-[#DC2626] border-rose-200',
  FAILED: 'bg-rose-50 text-[#DC2626] border-rose-200',
  EMAIL_FAILED: 'bg-rose-50 text-[#DC2626] border-rose-200',
  INACTIVE: 'bg-slate-100 text-[#64748B] border-[#E2E8F0]',
  BLOCKED_NO_CONSENT: 'bg-rose-50 text-[#DC2626] border-rose-200',
  VOID: 'bg-rose-50 text-[#DC2626] border-rose-200',
  NO_SHOW: 'bg-rose-50 text-[#DC2626] border-rose-200',
  EXPIRED: 'bg-slate-100 text-[#64748B] border-[#E2E8F0]'
};

export function StatusBadge({ status }: { status: string }) {
  const cls = STATUS_STYLES[status] ?? 'bg-slate-100 text-[#64748B] border-[#E2E8F0]';
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${cls}`}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}

export function LoadingSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" role="status" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-12 animate-pulse rounded-2xl bg-slate-200/70" />
      ))}
    </div>
  );
}

export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-white p-8 text-center">
      <p className="font-heading text-base font-semibold text-[#0F172A]">{title}</p>
      {description && <p className="mt-1 text-sm text-[#64748B]">{description}</p>}
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-[#DC2626]"
    >
      <div className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#DC2626] hover:bg-rose-100"
        >
          <RefreshCw className="h-3 w-3" /> Retry
        </button>
      )}
    </div>
  );
}

export function AccessDeniedCard({ message }: { message?: string }) {
  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50">
        <Lock className="h-6 w-6 text-[#DC2626]" aria-hidden="true" />
      </div>
      <h2 className="font-heading mt-4 text-lg font-bold text-[#0F172A]">Access Denied</h2>
      <p className="mt-1 text-sm text-[#64748B]">
        {message ?? 'Your current role, care relationship, or patient consent settings do not permit viewing this resource.'}
      </p>
    </div>
  );
}

export function formatMinorCurrency(cents: number, currency = 'INR'): string {
  const major = (cents / 100).toFixed(2);
  return `${currency} ${major}`;
}
