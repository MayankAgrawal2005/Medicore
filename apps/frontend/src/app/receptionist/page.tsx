import { AppShell } from '../../components/AppShell';
import { ReceptionistOverview } from '../../components/workspaces/ReceptionistViews';

export default function ReceptionistHomePage() {
  return (
    <AppShell requiredRole="RECEPTIONIST">
      <ReceptionistOverview />
    </AppShell>
  );
}
