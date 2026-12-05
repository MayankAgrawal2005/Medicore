import { AppShell } from '../../../components/AppShell';
import { PatientLabResultsView } from '../../../components/workspaces/PatientViews';

export default function PatientLabResultsPage() {
  return (
    <AppShell requiredRole="PATIENT">
      <PatientLabResultsView />
    </AppShell>
  );
}
