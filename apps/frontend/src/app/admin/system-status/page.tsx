import { AppShell } from '../../../components/AppShell';
import StatusPage from '../../status/page';

export default function AdminSystemStatusPage() {
  return (
    <AppShell requiredRole="HOSPITAL_ADMIN">
      <StatusPage />
    </AppShell>
  );
}
