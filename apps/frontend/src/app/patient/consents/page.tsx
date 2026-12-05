import { AppShell } from '../../../components/AppShell';
import { PatientConsentsView } from '../../../components/workspaces/PatientViews';

export default function PatientConsentsPage() {
  return (
    <AppShell requiredRole="PATIENT">
      <PatientConsentsView />
    </AppShell>
  );
}
