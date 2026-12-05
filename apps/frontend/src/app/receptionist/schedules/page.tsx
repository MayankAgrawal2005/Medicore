import { AppShell } from '../../../components/AppShell';
import { ReceptionistSchedulesView } from '../../../components/workspaces/ReceptionistViews';

export default function ReceptionistSchedulesPage() {
  return (
    <AppShell requiredRole="RECEPTIONIST">
      <ReceptionistSchedulesView />
    </AppShell>
  );
}
