import { AppShell } from '../../../components/AppShell';
import { BillingPatientsView } from '../../../components/workspaces/BillingViews';

export default function BillingPatientsPage() {
  return (
    <AppShell requiredRole="BILLING_OFFICER">
      <BillingPatientsView />
    </AppShell>
  );
}
