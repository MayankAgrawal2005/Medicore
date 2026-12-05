import { AppShell } from '../../components/AppShell';
import { PatientOverview } from '../../components/workspaces/PatientViews';

export default function PatientHomePage() {
  return (
    <AppShell requiredRole="PATIENT">
      <PatientOverview />
    </AppShell>
  );
}
