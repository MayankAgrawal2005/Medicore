import { AppShell } from '../../../components/AppShell';
import { PatientWaitlistView } from '../../../components/workspaces/PatientViews';

export default function PatientWaitlistPage() {
  return (
    <AppShell requiredRole="PATIENT">
      <PatientWaitlistView />
    </AppShell>
  );
}
