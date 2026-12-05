'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, ShieldCheck, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { BrandLogo } from '../../components/BrandLogo';
import { ApiError, apiFetch } from '../../lib/api';

const registerSchema = z
  .object({
    email: z.string().email('Valid email required'),
    password: z.string().min(10, 'Password must be at least 10 characters'),
    confirmPassword: z.string().min(10, 'Confirm password is required'),
    firstName: z.string().min(1, 'First name is required'),
    lastName: z.string().min(1, 'Last name is required'),
    dateOfBirth: z.string().min(4, 'Date of birth is required'),
    gender: z.enum(['FEMALE', 'MALE', 'OTHER']),
    phone: z.string().max(32).optional(),
    educationalAck: z.literal(true, {
      errorMap: () => ({ message: 'You must acknowledge synthetic educational simulation use' })
    })
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match'
  });

type RegisterForm = z.infer<typeof registerSchema>;

export default function RegisterPage() {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting }
  } = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: { gender: 'FEMALE' }
  });

  const onSubmit = async (values: RegisterForm) => {
    setServerError(null);
    try {
      await apiFetch(
        '/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({
            email: values.email,
            password: values.password,
            firstName: values.firstName,
            lastName: values.lastName,
            dateOfBirth: values.dateOfBirth,
            gender: values.gender,
            phone: values.phone || undefined
          })
        },
        false
      );
      router.push('/login');
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Registration failed');
    }
  };

  return (
    <main className="flex min-h-screen bg-[#F5F8FC]">
      <div className="mx-auto grid w-full max-w-6xl items-center gap-8 px-6 py-10 lg:grid-cols-12">
        {/* Visual Side Panel */}
        <section className="relative hidden overflow-hidden rounded-3xl border border-white/80 bg-gradient-to-br from-[#E6F7F5] via-[#F2F9FF] to-[#E8F1FF] p-10 shadow-xl shadow-blue-900/5 lg:col-span-5 lg:flex lg:min-h-[620px] lg:flex-col lg:justify-between">
          <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-teal-400/20 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-12 -left-10 h-48 w-48 rounded-full bg-blue-400/20 blur-2xl" />

          <div className="relative">
            <BrandLogo href="/" size="lg" subtitle="Patient Registration" />
            <h2 className="font-heading mt-8 text-3xl font-bold leading-snug text-[#0F172A]">
              Create your synthetic patient account.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#64748B]">
              Book appointments, manage consent preferences, view published laboratory results, and review simulated billing records.
            </p>
          </div>

          <div className="relative space-y-3">
            <div className="flex items-center gap-3 rounded-2xl border border-white/80 bg-white/80 px-4 py-3 text-xs font-medium text-[#0F172A]">
              <UserPlus className="h-4 w-4 shrink-0 text-[#0D9488]" />
              <span>Instant access to the Patient Portal</span>
            </div>
            <div className="flex items-center gap-3 rounded-2xl border border-white/80 bg-white/80 px-4 py-3 text-xs font-medium text-[#0F172A]">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#2563EB]" />
              <span>Synthetic data only — never submit real medical or identity details</span>
            </div>
          </div>
        </section>

        {/* Form Section */}
        <section className="mx-auto w-full max-w-xl lg:col-span-7">
          <div className="mc-card p-8 sm:p-10">
            <div className="mb-6 flex items-center justify-between">
              <BrandLogo href="/" size="md" />
              <Link href="/" className="text-xs font-medium text-[#64748B] hover:text-[#2563EB] hover:underline">
                Back to Home
              </Link>
            </div>

            <h1 className="font-heading text-2xl font-bold text-[#0F172A]">Patient Registration</h1>
            <p className="mt-1 text-sm text-[#64748B]">
              Creates a synthetic PATIENT account. Do not enter real medical or identity details.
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
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="firstName" className="block text-sm font-medium text-[#0F172A]">
                    First Name
                  </label>
                  <input
                    id="firstName"
                    placeholder="Synthetic"
                    {...register('firstName')}
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#E2E8F0] px-3.5 text-sm"
                  />
                  {errors.firstName && (
                    <p className="mt-1 text-xs text-[#DC2626]">{errors.firstName.message}</p>
                  )}
                </div>
                <div>
                  <label htmlFor="lastName" className="block text-sm font-medium text-[#0F172A]">
                    Last Name
                  </label>
                  <input
                    id="lastName"
                    placeholder="Patient"
                    {...register('lastName')}
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#E2E8F0] px-3.5 text-sm"
                  />
                  {errors.lastName && (
                    <p className="mt-1 text-xs text-[#DC2626]">{errors.lastName.message}</p>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="email" className="block text-sm font-medium text-[#0F172A]">
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  placeholder="patient.demo@patient.example"
                  {...register('email')}
                  className="mt-1.5 h-11 w-full rounded-xl border border-[#E2E8F0] px-3.5 text-sm"
                />
                {errors.email && (
                  <p className="mt-1 text-xs text-[#DC2626]">{errors.email.message}</p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="dateOfBirth" className="block text-sm font-medium text-[#0F172A]">
                    Date of Birth
                  </label>
                  <input
                    id="dateOfBirth"
                    type="date"
                    {...register('dateOfBirth')}
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#E2E8F0] px-3.5 text-sm"
                  />
                  {errors.dateOfBirth && (
                    <p className="mt-1 text-xs text-[#DC2626]">{errors.dateOfBirth.message}</p>
                  )}
                </div>
                <div>
                  <label htmlFor="gender" className="block text-sm font-medium text-[#0F172A]">
                    Gender
                  </label>
                  <select
                    id="gender"
                    {...register('gender')}
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#E2E8F0] px-3.5 text-sm"
                  >
                    <option value="FEMALE">Female</option>
                    <option value="MALE">Male</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="password" className="block text-sm font-medium text-[#0F172A]">
                    Password
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Min 10 characters"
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
                <div>
                  <label htmlFor="confirmPassword" className="block text-sm font-medium text-[#0F172A]">
                    Confirm Password
                  </label>
                  <input
                    id="confirmPassword"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Repeat password"
                    {...register('confirmPassword')}
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#E2E8F0] px-3.5 text-sm"
                  />
                  {errors.confirmPassword && (
                    <p className="mt-1 text-xs text-[#DC2626]">{errors.confirmPassword.message}</p>
                  )}
                </div>
              </div>

              <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-[#F8FAFC] p-3 text-xs text-[#64748B]">
                <input type="checkbox" {...register('educationalAck')} className="mt-0.5 rounded" />
                <span>
                  I acknowledge this is a synthetic educational platform and will not submit real PHI or identity documents.
                </span>
              </label>
              {errors.educationalAck && (
                <p className="text-xs text-[#DC2626]">{errors.educationalAck.message}</p>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="mc-btn-primary h-11 w-full text-sm"
              >
                {isSubmitting ? 'Creating Account...' : 'Register Synthetic Patient'}
              </button>
            </form>

            <div className="mt-6 border-t border-slate-100 pt-4 text-center text-xs text-[#64748B]">
              Already registered?{' '}
              <Link href="/login" className="font-semibold text-[#2563EB] hover:underline">
                Sign In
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
