import { AppShell } from '../../../components/AppShell';
import { NurseVitalsView } from '../../../components/workspaces/NurseViews';

export default function NurseVitalsPage() {
  return (
    <AppShell requiredRole="NURSE">
      <NurseVitalsView />
    </AppShell>
  );
}
