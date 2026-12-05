import { AppShell } from '../../../../components/AppShell';
import { PatientBookAppointmentView } from '../../../../components/workspaces/PatientViews';

export default function PatientBookAppointmentPage() {
  return (
    <AppShell requiredRole="PATIENT">
      <PatientBookAppointmentView />
    </AppShell>
  );
}
