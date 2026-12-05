import { AppShell } from '../../components/AppShell';
import { NurseOverview } from '../../components/workspaces/NurseViews';

export default function NurseHomePage() {
  return (
    <AppShell requiredRole="NURSE">
      <NurseOverview />
    </AppShell>
  );
}
