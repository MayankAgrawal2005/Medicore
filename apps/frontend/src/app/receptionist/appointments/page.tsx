import { AppShell } from '../../../components/AppShell';
import { ReceptionistAppointmentsView } from '../../../components/workspaces/ReceptionistViews';

export default function ReceptionistAppointmentsPage() {
  return (
    <AppShell requiredRole="RECEPTIONIST">
      <ReceptionistAppointmentsView />
    </AppShell>
  );
}
