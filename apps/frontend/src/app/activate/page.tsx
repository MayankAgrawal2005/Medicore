'use client';

import { Eye, EyeOff, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import React, { Suspense, useState } from 'react';
import { BrandLogo } from '../../components/BrandLogo';
import { ApiError, apiFetch } from '../../lib/api';

function ActivateForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activated, setActivated] = useState<{ email: string; role: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!token) {
      setError('Missing activation token. Please use the link from your invitation email.');
      return;
    }
    if (password.length < 10) {
      setError('Password must be at least 10 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ activated: boolean; email: string; role: string }>(
        '/auth/activate-staff',
        { method: 'POST', body: JSON.stringify({ token, password }) }
      );
      setActivated({ email: res.email, role: res.role });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Activation failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mc-card w-full max-w-md p-8">
      <div className="mb-6">
        <BrandLogo href="/" size="md" />
      </div>

      {activated ? (
        <div className="space-y-4">
          <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-[#16A34A]">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="font-heading text-2xl font-bold text-[#0F172A]">Account Activated</h1>
          <p className="text-sm text-[#64748B]">
            Your password has been set for <strong>{activated.email}</strong> ({activated.role.replace(/_/g, ' ')}).
          </p>
          <Link href="/login" className="mc-btn-primary h-11 w-full text-sm">
            Sign In to Workspace
          </Link>
        </div>
      ) : (
        <>
          <h1 className="font-heading text-2xl font-bold text-[#0F172A]">Activate Staff Account</h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Set a secure password (minimum 10 characters) to complete your staff onboarding.
          </p>

          {error && (
            <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="actPass" className="block text-sm font-medium text-[#0F172A]">
                New Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="actPass"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={10}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#E2E8F0] px-3.5 pr-10 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64748B]"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="actConfirm" className="block text-sm font-medium text-[#0F172A]">
                Confirm Password
              </label>
              <input
                id="actConfirm"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={10}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-xl border border-[#E2E8F0] px-3.5 text-sm"
              />
            </div>

            <button type="submit" disabled={loading} className="mc-btn-primary h-11 w-full text-sm">
              {loading ? 'Activating...' : 'Set Password & Activate'}
            </button>
          </form>
        </>
      )}
    </div>
  );
}

export default function ActivateStaffPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#F5F8FC] px-6 py-12">
      <Suspense fallback={<div className="text-sm text-[#64748B]">Loading activation...</div>}>
        <ActivateForm />
      </Suspense>
      <p className="mt-6 text-center text-xs text-[#64748B]">
        MediCore — Educational healthcare simulation. All records and transactions are simulated. Not for clinical use.
      </p>
    </main>
  );
}
