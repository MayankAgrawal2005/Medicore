'use client';

import { useParams } from 'next/navigation';
import { AppShell } from '../../../../components/AppShell';
import { BillingInvoiceDetailView } from '../../../../components/workspaces/BillingViews';

export default function BillingInvoiceDetailPage() {
  const params = useParams<{ id: string }>();
  return (
    <AppShell requiredRole="BILLING_OFFICER">
      <BillingInvoiceDetailView invoiceId={params.id} />
    </AppShell>
  );
}
