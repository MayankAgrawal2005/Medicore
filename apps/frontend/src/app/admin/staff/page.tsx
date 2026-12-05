import { AppShell } from '../../../components/AppShell';
import { AdminStaffView } from '../../../components/workspaces/AdminViews';

export default function AdminStaffPage() {
  return (
    <AppShell requiredRole="HOSPITAL_ADMIN">
      <AdminStaffView />
    </AppShell>
  );
}
