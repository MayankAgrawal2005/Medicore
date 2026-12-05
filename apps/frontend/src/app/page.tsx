import { EDUCATIONAL_DISCLAIMER } from '@medicore/shared';
import { Activity, CalendarCheck, Database, Lock, ShieldCheck } from 'lucide-react';
import Link from 'next/link';

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-between px-6 py-10">
      <div>
        <div
          role="note"
          aria-label="Educational Simulation Disclaimer"
          className="mb-8 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <strong>Educational Notice:</strong> {EDUCATIONAL_DISCLAIMER}
        </div>

        <header className="mb-10 flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
              Hospital, Appointment &amp; Patient Care Simulation
            </p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">
              MediCore Platform
            </h1>
            <p className="mt-2 max-w-xl text-slate-600">
              Role-based hospital operations, concurrency-safe appointment scheduling, consent-aware clinical records, and simulated billing.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/login"
              className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Sign In
            </Link>
            <Link
              href="/register"
              className="rounded-lg border border-teal-700 bg-white px-5 py-2.5 text-sm font-semibold text-teal-700 hover:bg-teal-50"
            >
              Patient Registration
            </Link>
            <Link
              href="/status"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              <Activity className="h-4 w-4 text-teal-700" /> System Status
            </Link>
          </div>
        </header>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <CalendarCheck className="h-5 w-5 text-teal-700" aria-hidden="true" />
            <h2 className="mt-3 font-semibold text-slate-900">Scheduling Engine</h2>
            <p className="mt-1 text-sm text-slate-600">
              IST-aware provider slots with database-level appointment overlap protection.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <ShieldCheck className="h-5 w-5 text-teal-700" aria-hidden="true" />
            <h2 className="mt-3 font-semibold text-slate-900">7-Role RBAC &amp; Consent</h2>
            <p className="mt-1 text-sm text-slate-600">
              Separate portals for Patient, Receptionist, Doctor, Nurse, Lab, Billing, and Admin.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <Lock className="h-5 w-5 text-teal-700" aria-hidden="true" />
            <h2 className="mt-3 font-semibold text-slate-900">Session Security</h2>
            <p className="mt-1 text-sm text-slate-600">
              HTTP-only cookies, rotating refresh tokens, CSRF protection, and audit trails.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <Database className="h-5 w-5 text-teal-700" aria-hidden="true" />
            <h2 className="mt-3 font-semibold text-slate-900">Synthetic Data Only</h2>
            <p className="mt-1 text-sm text-slate-600">
              All clinical records, lab orders, and INR billing transactions are simulated.
            </p>
          </div>
        </section>
      </div>

      <footer className="mt-12 border-t border-slate-200 pt-4 text-xs text-slate-500">
        {EDUCATIONAL_DISCLAIMER}
      </footer>
    </main>
  );
}
