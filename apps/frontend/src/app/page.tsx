import {
  Activity,
  BarChart3,
  CalendarCheck,
  CreditCard,
  FlaskConical,
  HeartPulse,
  ShieldCheck,
  Stethoscope
} from 'lucide-react';
import Link from 'next/link';
import { BrandLogo } from '../components/BrandLogo';

const CAPABILITIES = [
  {
    icon: CalendarCheck,
    title: 'Appointment Management',
    description:
      'Timezone-aware provider scheduling, conflict-safe slot booking, receptionist check-in, and waitlist management.',
    accent: 'from-blue-500 to-cyan-500'
  },
  {
    icon: HeartPulse,
    title: 'Patient Care',
    description:
      'Unified synthetic patient profiles, care team assignments, clinical record summaries, and granular consent controls.',
    accent: 'from-teal-500 to-emerald-500'
  },
  {
    icon: Stethoscope,
    title: 'Clinical Workflows',
    description:
      'Structured clinical consultations, vital signs recording, diagnosis notes, and controlled prescription issuance.',
    accent: 'from-indigo-500 to-blue-600'
  },
  {
    icon: FlaskConical,
    title: 'Laboratory Management',
    description:
      'End-to-end sample collection, processing, result verification, and controlled patient report publication.',
    accent: 'from-cyan-500 to-teal-600'
  },
  {
    icon: CreditCard,
    title: 'Billing Management',
    description:
      'Itemized simulated invoices, server-calculated totals, and idempotent simulated payment tracking.',
    accent: 'from-blue-600 to-indigo-600'
  },
  {
    icon: BarChart3,
    title: 'Hospital Analytics',
    description:
      'Department utilization, check-in wait times, laboratory turnaround metrics, and operational reporting.',
    accent: 'from-teal-600 to-cyan-600'
  }
];

export default function HomePage() {
  return (
    <div className="relative min-h-screen overflow-hidden bg-[#F5F8FC] text-[#0F172A]">
      {/* Subtle ambient background gradients */}
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-gradient-to-tr from-blue-200/40 via-cyan-100/40 to-teal-100/30 blur-3xl" />

      {/* Top Glass Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
          <BrandLogo href="/" size="md" />

          <nav aria-label="Primary Navigation" className="hidden items-center gap-7 text-sm font-medium text-[#64748B] md:flex">
            <Link href="/" className="text-[#0F172A] transition-colors hover:text-[#2563EB]">
              Home
            </Link>
            <a href="#capabilities" className="transition-colors hover:text-[#2563EB]">
              Capabilities
            </a>
            <Link href="/login" className="transition-colors hover:text-[#2563EB]">
              Login
            </Link>
            <Link href="/register" className="transition-colors hover:text-[#2563EB]">
              Sign Up
            </Link>
          </nav>

          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#0F172A] transition hover:border-blue-200 hover:bg-blue-50/50"
            >
              Sign In
            </Link>
            <Link
              href="/register"
              className="mc-btn-primary px-4 py-2 text-sm"
            >
              Register Patient
            </Link>
          </div>
        </div>
      </header>

      <main className="relative mx-auto max-w-6xl px-6 pb-16 pt-10 sm:pt-14">
        {/* Hero Container */}
        <section className="relative overflow-hidden rounded-3xl border border-white/80 bg-gradient-to-br from-[#EEF5FF] via-[#F7FBFF] to-[#E6F7F5] p-8 shadow-xl shadow-blue-900/5 sm:p-12 lg:p-14">
          {/* Decorative soft spheres inspired by reference */}
          <div className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-gradient-to-br from-blue-400/20 to-teal-300/20 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-16 left-1/3 h-44 w-44 rounded-full bg-gradient-to-tr from-cyan-300/25 to-blue-200/20 blur-2xl" />

          <div className="relative grid items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-blue-200/80 bg-white/80 px-3.5 py-1.5 text-xs font-medium text-[#2563EB] shadow-sm">
                <ShieldCheck className="h-3.5 w-3.5 text-[#0D9488]" />
                <span>Role-Based Healthcare Simulation Platform</span>
              </div>

              <h1 className="font-orbitron mt-5 text-3xl font-bold tracking-[0.04em] text-[#0F172A] sm:text-4xl lg:text-[2.75rem] lg:leading-[1.15]">
                Connected Care.{' '}
                <span className="bg-gradient-to-r from-[#2563EB] to-[#0D9488] bg-clip-text text-transparent">
                  Simplified Healthcare.
                </span>
              </h1>

              <p className="mt-4 max-w-xl text-base leading-relaxed text-[#64748B] sm:text-lg">
                Manage appointments, patient care, clinical workflows and hospital operations in one connected platform.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <Link href="/login" className="mc-btn-primary px-6 py-3 text-sm">
                  Access Workspace
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center justify-center rounded-xl border border-[#CBD5E1] bg-white/90 px-6 py-3 text-sm font-semibold text-[#0F172A] shadow-sm transition hover:border-[#2563EB] hover:text-[#2563EB]"
                >
                  Patient Registration
                </Link>
              </div>
            </div>

            {/* Clean Healthcare Visual Panel */}
            <div className="lg:col-span-5">
              <div className="relative mx-auto max-w-sm rounded-3xl border border-white/90 bg-white/85 p-6 shadow-lg shadow-blue-900/5 backdrop-blur-md">
                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-50 text-[#2563EB]">
                      <Activity className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="font-heading text-sm font-semibold text-[#0F172A]">Care Operations</p>
                      <p className="text-xs text-[#64748B]">7 Dedicated Role Portals</p>
                    </div>
                  </div>
                  <span className="rounded-full bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-[#0D9488]">
                    Consent-Aware
                  </span>
                </div>

                <div className="mt-4 space-y-3">
                  {[
                    { title: 'Appointments & Waitlists', sub: 'Conflict-protected provider slots', color: 'bg-blue-500' },
                    { title: 'Consultations, Vitals & Labs', sub: 'Controlled clinical lifecycle', color: 'bg-teal-500' },
                    { title: 'Simulated Billing & Analytics', sub: 'Invoices, payments & reporting', color: 'bg-cyan-500' }
                  ].map((row) => (
                    <div
                      key={row.title}
                      className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-[#F8FAFC] px-4 py-3"
                    >
                      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${row.color}`} />
                      <div>
                        <p className="text-xs font-semibold text-[#0F172A]">{row.title}</p>
                        <p className="text-[11px] text-[#64748B]">{row.sub}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities Grid */}
        <section id="capabilities" className="mt-16">
          <div className="text-center">
            <p className="font-heading text-xs font-semibold uppercase tracking-[0.18em] text-[#0D9488]">
              Platform Capabilities
            </p>
            <h2 className="font-heading mt-2 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
              Built for Every Hospital Role
            </h2>
            <p className="mx-auto mt-2 max-w-2xl text-sm text-[#64748B]">
              Dedicated portals for patients, receptionists, doctors, nurses, laboratory technicians, billing officers, and administrators.
            </p>
          </div>

          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {CAPABILITIES.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="mc-card group p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-lg hover:shadow-blue-900/5"
                >
                  <div
                    className={`inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br ${item.accent} text-white shadow-sm`}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h3 className="font-heading mt-4 text-lg font-semibold text-[#0F172A]">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#64748B]">
                    {item.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Clean Footer */}
      <footer className="border-t border-[#E2E8F0] bg-white/90">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-6 py-6 sm:flex-row sm:items-center sm:justify-between">
          <BrandLogo href="/" size="sm" />
          <p className="text-xs text-[#64748B]">
            MediCore — Educational healthcare simulation. All records and transactions are simulated. Not for clinical use.
          </p>
          <div className="flex items-center gap-4 text-xs font-medium text-[#64748B]">
            <Link href="/login" className="hover:text-[#2563EB]">
              Sign In
            </Link>
            <Link href="/register" className="hover:text-[#2563EB]">
              Register
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
