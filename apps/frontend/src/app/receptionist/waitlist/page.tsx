import { AppShell } from '../../../components/AppShell';
import { ReceptionistWaitlistView } from '../../../components/workspaces/ReceptionistViews';

export default function ReceptionistWaitlistPage() {
  return (
    <AppShell requiredRole="RECEPTIONIST">
      <ReceptionistWaitlistView />
    </AppShell>
  );
}
