import { AppShell } from '../../components/AppShell';
import { BillingOverview } from '../../components/workspaces/BillingViews';

export default function BillingHomePage() {
  return (
    <AppShell requiredRole="BILLING_OFFICER">
      <BillingOverview />
    </AppShell>
  );
}
