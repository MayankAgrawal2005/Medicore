import { AppShell } from '../../../components/AppShell';
import { AdminCareAssignmentsView } from '../../../components/workspaces/AdminViews';

export default function AdminCareAssignmentsPage() {
  return (
    <AppShell requiredRole="HOSPITAL_ADMIN">
      <AdminCareAssignmentsView />
    </AppShell>
  );
}
