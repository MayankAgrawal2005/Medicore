import { AppShell } from '../../../components/AppShell';
import { PatientProvidersView } from '../../../components/workspaces/PatientViews';

export default function PatientProvidersPage() {
  return (
    <AppShell requiredRole="PATIENT">
      <PatientProvidersView />
    </AppShell>
  );
}
