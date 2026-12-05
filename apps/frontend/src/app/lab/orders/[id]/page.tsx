'use client';

import { useParams } from 'next/navigation';
import { AppShell } from '../../../../components/AppShell';
import { LabOrderDetailView } from '../../../../components/workspaces/LabViews';

export default function LabOrderDetailPage() {
  const params = useParams<{ id: string }>();
  return (
    <AppShell requiredRole="LAB_TECHNICIAN">
      <LabOrderDetailView orderId={params.id} />
    </AppShell>
  );
}
