import { AppShell } from '../../../components/AppShell';
import { DoctorAppointmentsView } from '../../../components/workspaces/DoctorViews';

export default function DoctorAppointmentsPage() {
  return (
    <AppShell requiredRole="DOCTOR">
      <DoctorAppointmentsView />
    </AppShell>
  );
}
