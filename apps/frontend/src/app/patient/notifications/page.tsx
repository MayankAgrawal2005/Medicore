import { AppShell } from '../../../components/AppShell';
import { PatientNotificationsView } from '../../../components/workspaces/PatientViews';

export default function PatientNotificationsPage() {
  return (
    <AppShell requiredRole="PATIENT">
      <PatientNotificationsView />
    </AppShell>
  );
}
