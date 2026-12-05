'use client';

import { UserRole } from '@medicore/shared';
import { AppShell } from '../../components/AppShell';
import { LoadingSkeleton } from '../../components/UiPrimitives';
import { StaffProfileView } from '../../components/workspaces/StaffProfileView';
import { useAuth } from '../../lib/auth';

export default function StaffProfilePage() {
  const { user, isLoading } = useAuth();
  if (isLoading || !user) {
    return (
      <div className="mx-auto max-w-4xl p-8">
        <LoadingSkeleton rows={4} />
      </div>
    );
  }
  const role: UserRole = user.role;
  return (
    <AppShell requiredRole={role}>
      <StaffProfileView />
    </AppShell>
  );
}
