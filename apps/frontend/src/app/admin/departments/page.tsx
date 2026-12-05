import { AppShell } from '../../../components/AppShell';
import { AdminDepartmentsView } from '../../../components/workspaces/AdminViews';

export default function AdminDepartmentsPage() {
  return (
    <AppShell requiredRole="HOSPITAL_ADMIN">
      <AdminDepartmentsView />
    </AppShell>
  );
}
