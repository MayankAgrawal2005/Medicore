import { AppShell } from '../../../components/AppShell';
import { DoctorPatientsView } from '../../../components/workspaces/DoctorViews';

export default function DoctorPatientsPage() {
  return (
    <AppShell requiredRole="DOCTOR">
      <DoctorPatientsView />
    </AppShell>
  );
}
