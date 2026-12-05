import { AppShell } from '../../../components/AppShell';
import { PatientRecordsView } from '../../../components/workspaces/PatientViews';

export default function PatientRecordsPage() {
  return (
    <AppShell requiredRole="PATIENT">
      <PatientRecordsView />
    </AppShell>
  );
}
