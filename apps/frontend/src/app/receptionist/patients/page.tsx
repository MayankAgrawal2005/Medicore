import { AppShell } from '../../../components/AppShell';
import { ReceptionistPatientsView } from '../../../components/workspaces/ReceptionistViews';

export default function ReceptionistPatientsPage() {
  return (
    <AppShell requiredRole="RECEPTIONIST">
      <ReceptionistPatientsView />
    </AppShell>
  );
}
