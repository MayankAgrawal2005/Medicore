'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { UserRole } from '@medicore/shared';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, Eye, EyeOff, HeartPulse, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { BrandLogo } from '../../components/BrandLogo';
import { ApiError, apiFetch } from '../../lib/api';
import { roleDashboardPath, useAuth } from '../../lib/auth';

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required')
});

type LoginForm = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { refetchUser } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting }
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema)
  });

  const onSubmit = async (values: LoginForm) => {
    setServerError(null);
    try {
      const res = await apiFetch<{ user: { id: string; email: string; role: UserRole } }>(
        '/auth/login',
        {
          method: 'POST',
          body: JSON.stringify(values)
        },
        false
      );
      queryClient.clear();
      await refetchUser();
      router.push(roleDashboardPath(res.user.role));
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError(err.message);
      } else {
        setServerError('Unable to sign in. Please check your connection.');
      }
    }
  };

  return (
    <main className="flex min-h-screen bg-[#F5F8FC]">
      <div className="mx-auto grid w-full max-w-6xl items-center gap-8 px-6 py-10 lg:grid-cols-12">
        {/* Visual Side Panel */}
        <section className="relative hidden overflow-hidden rounded-3xl border border-white/80 bg-gradient-to-br from-[#E8F1FF] via-[#F3F9FF] to-[#E6F7F5] p-10 shadow-xl shadow-blue-900/5 lg:col-span-6 lg:flex lg:min-h-[560px] lg:flex-col lg:justify-between">
          <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-blue-400/20 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-12 -left-10 h-48 w-48 rounded-full bg-teal-400/20 blur-2xl" />

          <div className="relative">
            <BrandLogo href="/" size="lg" subtitle="Healthcare Portal" />
            <h2 className="font-heading mt-8 text-3xl font-bold leading-snug text-[#0F172A]">
              Welcome back to your connected care workspace.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#64748B]">
              Sign in to access your role-specific dashboard for appointments, clinical encounters, laboratory orders, billing, or hospital operations.
            </p>
          </div>

          <div className="relative space-y-3">
            {[
              { icon: CalendarCheck, text: 'Schedule and manage provider appointments' },
              { icon: HeartPulse, text: 'Consent-aware clinical summaries & vitals' },
              { icon: ShieldCheck, text: 'Role-protected healthcare simulation portals' }
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.text}
                  className="flex items-center gap-3 rounded-2xl border border-white/80 bg-white/75 px-4 py-3 text-xs font-medium text-[#0F172A] backdrop-blur-sm"
                >
                  <Icon className="h-4 w-4 shrink-0 text-[#2563EB]" />
                  <span>{item.text}</span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Form Section */}
        <section className="mx-auto w-full max-w-md lg:col-span-6">
          <div className="mc-card p-8 sm:p-10">
            <div className="mb-6">
              <BrandLogo href="/" size="md" />
            </div>

            <h1 className="font-heading text-2xl font-bold text-[#0F172A]">Sign In</h1>
            <p className="mt-1 text-sm text-[#64748B]">
              Access your role-specific healthcare simulation workspace.
            </p>

            {serverError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
              >
                {serverError}
              </div>
            )}

            <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
              <div>
                <label htmlFor="email" className="block text-sm font-medium text-[#0F172A]">
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="name@medicore.example"
                  {...register('email')}
                  className="mt-1.5 h-11 w-full rounded-xl border border-[#E2E8F0] px-3.5 text-sm"
                />
                {errors.email && (
                  <p className="mt-1 text-xs text-[#DC2626]">{errors.email.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="password" className="block text-sm font-medium text-[#0F172A]">
                  Password
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    {...register('password')}
                    className="h-11 w-full rounded-xl border border-[#E2E8F0] px-3.5 pr-10 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F172A]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {errors.password && (
                  <p className="mt-1 text-xs text-[#DC2626]">{errors.password.message}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="mc-btn-primary h-11 w-full text-sm"
              >
                {isSubmitting ? 'Signing in...' : 'Sign In'}
              </button>
            </form>

            <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-[#64748B]">
              <Link href="/register" className="font-semibold text-[#2563EB] hover:underline">
                New synthetic patient? Register
              </Link>
              <Link href="/" className="font-medium hover:text-[#0F172A] hover:underline">
                Home
              </Link>
            </div>
          </div>

          <p className="mt-4 text-center text-xs text-[#64748B]">
            MediCore — Educational healthcare simulation. All records and transactions are simulated. Not for clinical use.
          </p>
        </section>
      </div>
    </main>
  );
}
