import { AppShell } from '../../components/AppShell';
import { AdminOverview } from '../../components/workspaces/AdminViews';

export default function AdminHomePage() {
  return (
    <AppShell requiredRole="HOSPITAL_ADMIN">
      <AdminOverview />
    </AppShell>
  );
}
