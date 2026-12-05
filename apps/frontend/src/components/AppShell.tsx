'use client';

import { EDUCATIONAL_DISCLAIMER, UserRole } from '@medicore/shared';
import { Bell, LogOut, Menu, ShieldAlert, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { roleDashboardPath, useAuth } from '../lib/auth';
import { AccessDeniedCard, LoadingSkeleton } from './UiPrimitives';

export interface NavItem {
  label: string;
  href: string;
}

const ROLE_NAV: Record<UserRole, NavItem[]> = {
  PATIENT: [
    { label: 'Overview', href: '/patient' },
    { label: 'Profile', href: '/patient/profile' },
    { label: 'Providers', href: '/patient/providers' },
    { label: 'Appointments', href: '/patient/appointments' },
    { label: 'Book Slot', href: '/patient/appointments/book' },
    { label: 'Waitlist', href: '/patient/waitlist' },
    { label: 'Clinical Records', href: '/patient/records' },
    { label: 'Prescriptions', href: '/patient/prescriptions' },
    { label: 'Lab Results', href: '/patient/lab-results' },
    { label: 'Billing', href: '/patient/billing' },
    { label: 'Consents', href: '/patient/consents' },
    { label: 'Notifications', href: '/patient/notifications' }
  ],
  RECEPTIONIST: [
    { label: 'Overview', href: '/receptionist' },
    { label: 'Patients', href: '/receptionist/patients' },
    { label: 'Register Patient', href: '/receptionist/patients/new' },
    { label: 'Providers', href: '/receptionist/providers' },
    { label: 'Schedules', href: '/receptionist/schedules' },
    { label: 'Appointments', href: '/receptionist/appointments' },
    { label: 'Waitlist', href: '/receptionist/waitlist' }
  ],
  DOCTOR: [
    { label: 'Overview', href: '/doctor' },
    { label: 'Schedule', href: '/doctor/schedule' },
    { label: 'Appointments', href: '/doctor/appointments' },
    { label: 'Assigned Patients', href: '/doctor/patients' },
    { label: 'Encounters', href: '/doctor/encounters' },
    { label: 'Prescriptions', href: '/doctor/prescriptions' },
    { label: 'Lab Orders', href: '/doctor/lab-orders' }
  ],
  NURSE: [
    { label: 'Overview', href: '/nurse' },
    { label: 'Assigned Patients', href: '/nurse/patients' },
    { label: 'Appointments', href: '/nurse/appointments' },
    { label: 'Encounters', href: '/nurse/encounters' },
    { label: 'Record Vitals', href: '/nurse/vitals' }
  ],
  LAB_TECHNICIAN: [
    { label: 'Overview', href: '/lab' },
    { label: 'Lab Orders', href: '/lab/orders' },
    { label: 'Results', href: '/lab/results' }
  ],
  BILLING_OFFICER: [
    { label: 'Overview', href: '/billing' },
    { label: 'Patients', href: '/billing/patients' },
    { label: 'Invoices', href: '/billing/invoices' },
    { label: 'New Invoice', href: '/billing/invoices/new' },
    { label: 'Payments', href: '/billing/payments' }
  ],
  HOSPITAL_ADMIN: [
    { label: 'Overview', href: '/admin' },
    { label: 'Staff', href: '/admin/staff' },
    { label: 'Departments', href: '/admin/departments' },
    { label: 'Care Assignments', href: '/admin/care-assignments' },
    { label: 'Providers', href: '/admin/providers' },
    { label: 'Audit Logs', href: '/admin/audit-logs' },
    { label: 'Analytics', href: '/admin/analytics' },
    { label: 'Integrations', href: '/admin/integrations' },
    { label: 'System Status', href: '/admin/system-status' }
  ]
};

export function AppShell({
  requiredRole,
  children
}: {
  requiredRole: UserRole;
  children: React.ReactNode;
}) {
  const { user, isLoading, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace('/login');
    }
  }, [isLoading, user, router]);

  if (isLoading) {
    return (
      <div className="mx-auto max-w-5xl p-8">
        <LoadingSkeleton rows={4} />
      </div>
    );
  }

  if (!user) {
    return null;
  }

  if (user.role !== requiredRole) {
    return (
      <div className="min-h-screen bg-slate-50 p-8">
        <AccessDeniedCard
          message={`This workspace is restricted to ${requiredRole}. You are signed in as ${user.role}.`}
        />
        <div className="mt-4 text-center">
          <Link
            href={roleDashboardPath(user.role)}
            className="text-sm font-medium text-teal-700 underline"
          >
            Go to your {user.role} dashboard
          </Link>
        </div>
      </div>
    );
  }

  const navItems = ROLE_NAV[user.role] ?? [];

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col bg-slate-900 text-slate-100 md:flex">
        <div className="border-b border-slate-800 px-5 py-4">
          <Link href={roleDashboardPath(user.role)} className="text-lg font-bold tracking-tight text-white">
            MediCore
          </Link>
          <p className="mt-1 text-xs font-medium text-teal-400">
            Role: {user.role.replace(/_/g, ' ')}
          </p>
        </div>
        <nav aria-label="Role Navigation" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {navItems.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`block rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-teal-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-slate-800 p-3">
          <button
            type="button"
            onClick={() => void logout()}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <LogOut className="h-4 w-4" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="w-64 bg-slate-900 p-4 text-slate-100">
            <div className="mb-4 flex items-center justify-between">
              <span className="font-bold">MediCore</span>
              <button type="button" onClick={() => setMobileOpen(false)} aria-label="Close menu">
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="space-y-1">
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="block rounded px-3 py-2 text-sm text-slate-200 hover:bg-slate-800"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
          <div className="flex-1 bg-black/40" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex flex-1 flex-col">
        <header className="border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded p-1.5 text-slate-700 hover:bg-slate-100 md:hidden"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <span className="rounded-md bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 border border-amber-200 inline-flex items-center gap-1.5">
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                Educational Simulation
              </span>
            </div>

            <div className="flex items-center gap-4 text-sm">
              {user.role === 'PATIENT' && (
                <Link
                  href="/patient/notifications"
                  className="text-slate-600 hover:text-teal-700"
                  aria-label="Notifications"
                >
                  <Bell className="h-4 w-4" />
                </Link>
              )}
              <span className="hidden text-slate-600 sm:inline">{user.email}</span>
              <button
                type="button"
                onClick={() => void logout()}
                className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 md:hidden"
              >
                Sign Out
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>

        <footer className="border-t border-slate-200 bg-white px-6 py-3 text-xs text-slate-500">
          {EDUCATIONAL_DISCLAIMER}
        </footer>
      </div>
    </div>
  );
}
