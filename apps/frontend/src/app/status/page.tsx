'use client';

import { EDUCATIONAL_DISCLAIMER } from '@medicore/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { ErrorBanner, LoadingSkeleton, PageHeader, StatusBadge } from '../../components/UiPrimitives';
import { apiFetch } from '../../lib/api';

export default function StatusPage() {
  const healthQuery = useQuery({
    queryKey: ['system', 'health'],
    queryFn: () => apiFetch<{ status: string; service: string; timestamp: string }>('/health')
  });

  const readyQuery = useQuery({
    queryKey: ['system', 'ready'],
    queryFn: () => apiFetch<{ status: string; database: string; timestamp: string }>('/ready')
  });

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <PageHeader
        title="System Status"
        subtitle="Safe backend API liveness and database readiness checks."
        action={
          <Link href="/" className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            Back Home
          </Link>
        }
      />

      {healthQuery.isLoading || readyQuery.isLoading ? (
        <LoadingSkeleton rows={2} />
      ) : healthQuery.isError || readyQuery.isError ? (
        <ErrorBanner
          message="Backend or database readiness check failed."
          onRetry={() => {
            void healthQuery.refetch();
            void readyQuery.refetch();
          }}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">Express API</h2>
              <StatusBadge status="ACTIVE" />
            </div>
            <p className="mt-2 text-sm text-slate-600">Service: {healthQuery.data?.service}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">PostgreSQL Database</h2>
              <StatusBadge status="ACTIVE" />
            </div>
            <p className="mt-2 text-sm text-slate-600">State: {readyQuery.data?.database}</p>
          </div>
        </div>
      )}

      <p className="mt-10 text-xs text-slate-500">{EDUCATIONAL_DISCLAIMER}</p>
    </main>
  );
}
