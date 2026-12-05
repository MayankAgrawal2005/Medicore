import { AppShell } from '../../../components/AppShell';
import { AdminIntegrationsView } from '../../../components/workspaces/AdminViews';

export default function AdminIntegrationsPage() {
  return (
    <AppShell requiredRole="HOSPITAL_ADMIN">
      <AdminIntegrationsView />
    </AppShell>
  );
}
