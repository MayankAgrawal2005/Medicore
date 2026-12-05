import { AppShell } from '../../../components/AppShell';
import { DoctorLabOrdersView } from '../../../components/workspaces/DoctorViews';

export default function DoctorLabOrdersPage() {
  return (
    <AppShell requiredRole="DOCTOR">
      <DoctorLabOrdersView />
    </AppShell>
  );
}
