import { AppShell } from '../../../components/AppShell';
import { AdminAuditLogsView } from '../../../components/workspaces/AdminViews';

export default function AdminAuditLogsPage() {
  return (
    <AppShell requiredRole="HOSPITAL_ADMIN">
      <AdminAuditLogsView />
    </AppShell>
  );
}
