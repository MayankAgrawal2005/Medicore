import { AppShell } from '../../../components/AppShell';
import { PatientProfileView } from '../../../components/workspaces/PatientViews';

export default function PatientProfilePage() {
  return (
    <AppShell requiredRole="PATIENT">
      <PatientProfileView />
    </AppShell>
  );
}
