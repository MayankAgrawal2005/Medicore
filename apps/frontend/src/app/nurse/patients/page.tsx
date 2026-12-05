import { AppShell } from '../../../components/AppShell';
import { NursePatientsView } from '../../../components/workspaces/NurseViews';

export default function NursePatientsPage() {
  return (
    <AppShell requiredRole="NURSE">
      <NursePatientsView />
    </AppShell>
  );
}
