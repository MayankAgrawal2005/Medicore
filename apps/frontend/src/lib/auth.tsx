'use client';

import { UserRole } from '@medicore/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import React, { createContext, useContext, useEffect, useRef } from 'react';
import { ApiError, apiFetch } from './api';

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  patient?: {
    id: string;
    mrn: string;
    firstName: string;
    lastName: string;
  } | null;
  staff?: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    departmentId: string;
  } | null;
}

export function roleDashboardPath(role: UserRole): string {
  switch (role) {
    case 'PATIENT':
      return '/patient';
    case 'RECEPTIONIST':
      return '/receptionist';
    case 'DOCTOR':
      return '/doctor';
    case 'NURSE':
      return '/nurse';
    case 'LAB_TECHNICIAN':
      return '/lab';
    case 'BILLING_OFFICER':
      return '/billing';
    case 'HOSPITAL_ADMIN':
      return '/admin';
    default:
      return '/login';
  }
}

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  refetchUser: () => Promise<unknown>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  isLoading: true,
  refetchUser: async () => {},
  logout: async () => {}
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const lastUserIdRef = useRef<string | null>(null);

  const { data, isLoading, refetch } = useQuery<AuthUser | null>({
    queryKey: ['auth', 'me'],
    queryFn: async () => {
      try {
        const res = await apiFetch<{ user: AuthUser }>('/auth/me');
        return res.user;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          return null;
        }
        return null;
      }
    },
    retry: false,
    staleTime: 60_000
  });

  useEffect(() => {
    const currentId = data?.id ?? null;
    if (lastUserIdRef.current && lastUserIdRef.current !== currentId) {
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
    }
    lastUserIdRef.current = currentId;
  }, [data?.id, queryClient]);

  const logout = async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST', body: JSON.stringify({}) }, false);
    } finally {
      queryClient.clear();
      router.push('/login');
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user: data ?? null,
        isLoading,
        refetchUser: refetch,
        logout
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
