import { EDUCATIONAL_DISCLAIMER } from '@medicore/shared';
import { ShieldCheck, Database, Lock } from 'lucide-react';

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-between px-6 py-10">
      <div>
        <div
          role="note"
          aria-label="Educational Simulation Disclaimer"
          className="mb-8 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <strong>Educational Notice:</strong> {EDUCATIONAL_DISCLAIMER}
        </div>

        <header className="mb-10">
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
            Phase 01 Foundation
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">
            MediCore Platform
          </h1>
          <p className="mt-2 text-slate-600">
            Hospital, Appointment &amp; Patient Care Management Simulation Platform.
          </p>
        </header>

        <section className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <Database className="h-5 w-5 text-teal-700" aria-hidden="true" />
            <h2 className="mt-3 font-semibold text-slate-900">Clinical Database</h2>
            <p className="mt-1 text-sm text-slate-600">
              PostgreSQL + Prisma schema with appointment overlap exclusion constraints.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <Lock className="h-5 w-5 text-teal-700" aria-hidden="true" />
            <h2 className="mt-3 font-semibold text-slate-900">Auth &amp; Sessions</h2>
            <p className="mt-1 text-sm text-slate-600">
              Argon2id hashing, HTTP-only cookies, and rotating refresh tokens with reuse detection.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <ShieldCheck className="h-5 w-5 text-teal-700" aria-hidden="true" />
            <h2 className="mt-3 font-semibold text-slate-900">RBAC &amp; Consent</h2>
            <p className="mt-1 text-sm text-slate-600">
              Seven-role least-privilege RBAC, record-level checks, consent gates, and audit logs.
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
