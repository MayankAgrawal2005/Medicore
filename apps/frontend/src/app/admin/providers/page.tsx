import { AppShell } from '../../../components/AppShell';
import { PatientProvidersView } from '../../../components/workspaces/PatientViews';

export default function AdminProvidersPage() {
  return (
    <AppShell requiredRole="HOSPITAL_ADMIN">
      <PatientProvidersView />
    </AppShell>
  );
}
