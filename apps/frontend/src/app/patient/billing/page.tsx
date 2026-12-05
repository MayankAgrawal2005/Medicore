import { AppShell } from '../../../components/AppShell';
import { PatientBillingView } from '../../../components/workspaces/PatientViews';

export default function PatientBillingPage() {
  return (
    <AppShell requiredRole="PATIENT">
      <PatientBillingView />
    </AppShell>
  );
}
