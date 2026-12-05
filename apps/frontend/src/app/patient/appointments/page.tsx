import { AppShell } from '../../../components/AppShell';
import { PatientAppointmentsView } from '../../../components/workspaces/PatientViews';

export default function PatientAppointmentsPage() {
  return (
    <AppShell requiredRole="PATIENT">
      <PatientAppointmentsView />
    </AppShell>
  );
}
