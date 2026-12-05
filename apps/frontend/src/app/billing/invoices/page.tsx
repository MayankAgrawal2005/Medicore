import { AppShell } from '../../../components/AppShell';
import { BillingInvoicesView } from '../../../components/workspaces/BillingViews';

export default function BillingInvoicesPage() {
  return (
    <AppShell requiredRole="BILLING_OFFICER">
      <BillingInvoicesView />
    </AppShell>
  );
}
