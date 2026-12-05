import { AppShell } from '../../../../components/AppShell';
import { BillingNewInvoiceView } from '../../../../components/workspaces/BillingViews';

export default function BillingNewInvoicePage() {
  return (
    <AppShell requiredRole="BILLING_OFFICER">
      <BillingNewInvoiceView />
    </AppShell>
  );
}
