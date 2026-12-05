'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { EDUCATIONAL_DISCLAIMER } from '@medicore/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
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
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-6 py-10">
      <div className="rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
          Synthetic Patient Portal
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">Patient Registration</h1>
        <p className="mt-1 text-sm text-slate-600">
          Creates a synthetic PATIENT account. Do not enter real medical or identity details.
        </p>

        {serverError && (
          <div role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="firstName" className="block text-sm font-medium text-slate-700">First Name</label>
              <input id="firstName" {...register('firstName')} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              {errors.firstName && <p className="mt-1 text-xs text-rose-600">{errors.firstName.message}</p>}
            </div>
            <div>
              <label htmlFor="lastName" className="block text-sm font-medium text-slate-700">Last Name</label>
              <input id="lastName" {...register('lastName')} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              {errors.lastName && <p className="mt-1 text-xs text-rose-600">{errors.lastName.message}</p>}
            </div>
          </div>

          <div>
            <label htmlFor="email" className="block text-sm font-medium text-slate-700">Email</label>
            <input id="email" type="email" {...register('email')} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            {errors.email && <p className="mt-1 text-xs text-rose-600">{errors.email.message}</p>}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="dateOfBirth" className="block text-sm font-medium text-slate-700">Date of Birth</label>
              <input id="dateOfBirth" type="date" {...register('dateOfBirth')} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              {errors.dateOfBirth && <p className="mt-1 text-xs text-rose-600">{errors.dateOfBirth.message}</p>}
            </div>
            <div>
              <label htmlFor="gender" className="block text-sm font-medium text-slate-700">Gender</label>
              <select id="gender" {...register('gender')} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                <option value="FEMALE">Female</option>
                <option value="MALE">Male</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="password" className="block text-sm font-medium text-slate-700">Password</label>
              <input id="password" type="password" {...register('password')} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              {errors.password && <p className="mt-1 text-xs text-rose-600">{errors.password.message}</p>}
            </div>
            <div>
              <label htmlFor="confirmPassword" className="block text-sm font-medium text-slate-700">Confirm Password</label>
              <input id="confirmPassword" type="password" {...register('confirmPassword')} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              {errors.confirmPassword && <p className="mt-1 text-xs text-rose-600">{errors.confirmPassword.message}</p>}
            </div>
          </div>

          <label className="flex items-start gap-2 text-xs text-slate-600">
            <input type="checkbox" {...register('educationalAck')} className="mt-0.5" />
            <span>I acknowledge this is a synthetic educational platform and will not submit real PHI or identity documents.</span>
          </label>
          {errors.educationalAck && <p className="text-xs text-rose-600">{errors.educationalAck.message}</p>}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {isSubmitting ? 'Creating Account...' : 'Register Synthetic Patient'}
          </button>
        </form>

        <div className="mt-5 text-center text-xs text-slate-600">
          Already registered? <Link href="/login" className="font-medium text-teal-700 hover:underline">Sign In</Link>
        </div>
      </div>
      <p className="mt-6 text-center text-xs text-slate-500">{EDUCATIONAL_DISCLAIMER}</p>
    </main>
  );
}
