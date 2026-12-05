import { AppShell } from '../../../components/AppShell';
import { NurseVitalsView } from '../../../components/workspaces/NurseViews';

export default function NurseEncountersPage() {
  return (
    <AppShell requiredRole="NURSE">
      <NurseVitalsView />
    </AppShell>
  );
}
