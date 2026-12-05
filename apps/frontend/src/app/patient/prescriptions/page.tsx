import { AppShell } from '../../../components/AppShell';
import { PatientPrescriptionsView } from '../../../components/workspaces/PatientViews';

export default function PatientPrescriptionsPage() {
  return (
    <AppShell requiredRole="PATIENT">
      <PatientPrescriptionsView />
    </AppShell>
  );
}
