import { AppShell } from '../../components/AppShell';
import { DoctorOverview } from '../../components/workspaces/DoctorViews';

export default function DoctorHomePage() {
  return (
    <AppShell requiredRole="DOCTOR">
      <DoctorOverview />
    </AppShell>
  );
}
