'use client';

import { UserRole } from '@medicore/shared';
import {
  BarChart3,
  Bell,
  Building2,
  Calendar,
  CalendarPlus,
  ClipboardList,
  Clock,
  CreditCard,
  FileText,
  FlaskConical,
  HeartPulse,
  LayoutDashboard,
  LogOut,
  Menu,
  Pill,
  Receipt,
  ShieldCheck,
  Stethoscope,
  UserCheck,
  UserCircle,
  UserPlus,
  Users,
  Workflow,
  X
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { roleDashboardPath, useAuth } from '../lib/auth';
import { BrandLogo } from './BrandLogo';
import { AccessDeniedCard, LoadingSkeleton } from './UiPrimitives';

export interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ROLE_NAV: Record<UserRole, NavItem[]> = {
  PATIENT: [
    { label: 'Overview', href: '/patient', icon: LayoutDashboard },
    { label: 'Profile', href: '/patient/profile', icon: UserCircle },
    { label: 'Providers', href: '/patient/providers', icon: Stethoscope },
    { label: 'Appointments', href: '/patient/appointments', icon: Calendar },
    { label: 'Book Slot', href: '/patient/appointments/book', icon: CalendarPlus },
    { label: 'Waitlist', href: '/patient/waitlist', icon: Clock },
    { label: 'Clinical Records', href: '/patient/records', icon: FileText },
    { label: 'Prescriptions', href: '/patient/prescriptions', icon: Pill },
    { label: 'Lab Results', href: '/patient/lab-results', icon: FlaskConical },
    { label: 'Billing', href: '/patient/billing', icon: CreditCard },
    { label: 'Consents', href: '/patient/consents', icon: ShieldCheck },
    { label: 'Notifications', href: '/patient/notifications', icon: Bell }
  ],
  RECEPTIONIST: [
    { label: 'Overview', href: '/receptionist', icon: LayoutDashboard },
    { label: 'Patients', href: '/receptionist/patients', icon: Users },
    { label: 'Register Patient', href: '/receptionist/patients/new', icon: UserPlus },
    { label: 'Providers', href: '/receptionist/providers', icon: Stethoscope },
    { label: 'Schedules', href: '/receptionist/schedules', icon: Clock },
    { label: 'Appointments', href: '/receptionist/appointments', icon: Calendar },
    { label: 'Waitlist', href: '/receptionist/waitlist', icon: ClipboardList }
  ],
  DOCTOR: [
    { label: 'Overview', href: '/doctor', icon: LayoutDashboard },
    { label: 'Schedule', href: '/doctor/schedule', icon: Clock },
    { label: 'Appointments', href: '/doctor/appointments', icon: Calendar },
    { label: 'Assigned Patients', href: '/doctor/patients', icon: Users },
    { label: 'Consultations', href: '/doctor/encounters', icon: Stethoscope },
    { label: 'Prescriptions', href: '/doctor/prescriptions', icon: Pill },
    { label: 'Lab Orders', href: '/doctor/lab-orders', icon: FlaskConical }
  ],
  NURSE: [
    { label: 'Overview', href: '/nurse', icon: LayoutDashboard },
    { label: 'Assigned Patients', href: '/nurse/patients', icon: Users },
    { label: 'Appointments', href: '/nurse/appointments', icon: Calendar },
    { label: 'Consultations', href: '/nurse/encounters', icon: Stethoscope },
    { label: 'Record Vitals', href: '/nurse/vitals', icon: HeartPulse }
  ],
  LAB_TECHNICIAN: [
    { label: 'Overview', href: '/lab', icon: LayoutDashboard },
    { label: 'Lab Orders', href: '/lab/orders', icon: FlaskConical },
    { label: 'Results', href: '/lab/results', icon: FileText }
  ],
  BILLING_OFFICER: [
    { label: 'Overview', href: '/billing', icon: LayoutDashboard },
    { label: 'Patients', href: '/billing/patients', icon: Users },
    { label: 'Invoices', href: '/billing/invoices', icon: Receipt },
    { label: 'New Invoice', href: '/billing/invoices/new', icon: FileText },
    { label: 'Payments', href: '/billing/payments', icon: CreditCard }
  ],
  HOSPITAL_ADMIN: [
    { label: 'Overview', href: '/admin', icon: LayoutDashboard },
    { label: 'Staff', href: '/admin/staff', icon: Users },
    { label: 'Departments', href: '/admin/departments', icon: Building2 },
    { label: 'Care Assignments', href: '/admin/care-assignments', icon: UserCheck },
    { label: 'Providers', href: '/admin/providers', icon: Stethoscope },
    { label: 'Audit Logs', href: '/admin/audit-logs', icon: ShieldCheck },
    { label: 'Analytics', href: '/admin/analytics', icon: BarChart3 },
    { label: 'Integration Activity', href: '/admin/integrations', icon: Workflow }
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
      <div className="min-h-screen bg-[#F5F8FC] p-8">
        <AccessDeniedCard
          message={`This workspace is restricted to ${requiredRole}. You are signed in as ${user.role}.`}
        />
        <div className="mt-4 text-center">
          <Link
            href={roleDashboardPath(user.role)}
            className="text-sm font-semibold text-[#2563EB] hover:underline"
          >
            Go to your {user.role.replace(/_/g, ' ')} dashboard
          </Link>
        </div>
      </div>
    );
  }

  const navItems = ROLE_NAV[user.role] ?? [];
  const roleLabel = user.role.replace(/_/g, ' ');

  return (
    <div className="flex min-h-screen bg-[#F5F8FC] text-[#0F172A]">
      {/* Desktop Light Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[#E2E8F0] bg-white/95 md:flex">
        <div className="border-b border-[#E2E8F0] px-5 py-4">
          <BrandLogo href="/" size="sm" />
          <div className="mt-3 inline-flex items-center rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#2563EB]">
            {roleLabel}
          </div>
        </div>

        <nav aria-label="Role Navigation" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {navItems.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                  active
                    ? 'bg-gradient-to-r from-[#2563EB] to-[#0D9488] text-white shadow-sm shadow-blue-600/20'
                    : 'text-[#64748B] hover:bg-blue-50/70 hover:text-[#0F172A]'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : 'text-[#64748B]'}`} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-[#E2E8F0] p-3">
          <button
            type="button"
            onClick={() => void logout()}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-[#64748B] transition hover:bg-rose-50 hover:text-[#DC2626]"
          >
            <LogOut className="h-4 w-4" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="flex w-68 flex-col border-r border-[#E2E8F0] bg-white p-4 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-[#E2E8F0] pb-3">
              <BrandLogo href="/" size="sm" />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close menu"
                className="rounded-lg p-1.5 text-[#64748B] hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const active = pathname === item.href;
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium ${
                      active
                        ? 'bg-gradient-to-r from-[#2563EB] to-[#0D9488] text-white'
                        : 'text-[#64748B] hover:bg-blue-50/70 hover:text-[#0F172A]'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>
          <div className="flex-1 bg-slate-900/25 backdrop-blur-[1px]" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-[#E2E8F0] bg-white/85 px-4 py-3 backdrop-blur-md sm:px-6">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded-xl border border-[#E2E8F0] bg-white p-2 text-[#0F172A] hover:bg-slate-50 md:hidden"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50/80 px-3 py-1 text-xs font-semibold text-[#0D9488]">
                {roleLabel} Workspace
              </span>
            </div>

            <div className="flex items-center gap-3 text-sm">
              {user.role === 'PATIENT' && (
                <Link
                  href="/patient/notifications"
                  className="rounded-xl border border-[#E2E8F0] bg-white p-2 text-[#64748B] transition hover:border-blue-200 hover:text-[#2563EB]"
                  aria-label="Notifications"
                >
                  <Bell className="h-4 w-4" />
                </Link>
              )}
              <Link
                href={user.role === 'PATIENT' ? '/patient/profile' : '/profile'}
                className="flex items-center gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 transition hover:border-blue-200 hover:bg-blue-50/50"
                title="View & edit your profile"
              >
                <UserCircle className="h-4 w-4 text-[#2563EB]" />
                <span className="hidden text-xs font-medium text-[#0F172A] sm:inline">{user.email}</span>
              </Link>
              <button
                type="button"
                onClick={() => void logout()}
                className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#64748B] hover:border-rose-200 hover:text-[#DC2626] md:hidden"
              >
                Sign Out
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>

        <footer className="border-t border-[#E2E8F0] bg-white/90 px-6 py-3 text-xs text-[#64748B]">
          MediCore — Educational healthcare simulation. All records and transactions are simulated. Not for clinical use.
        </footer>
      </div>
    </div>
  );
}
