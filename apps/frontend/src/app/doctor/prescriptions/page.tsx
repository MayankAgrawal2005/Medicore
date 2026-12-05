import { AppShell } from '../../../components/AppShell';
import { DoctorPrescriptionsView } from '../../../components/workspaces/DoctorViews';

export default function DoctorPrescriptionsPage() {
  return (
    <AppShell requiredRole="DOCTOR">
      <DoctorPrescriptionsView />
    </AppShell>
  );
}
