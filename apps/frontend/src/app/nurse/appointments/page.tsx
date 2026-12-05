import { AppShell } from '../../../components/AppShell';
import { NurseAppointmentsView } from '../../../components/workspaces/NurseViews';

export default function NurseAppointmentsPage() {
  return (
    <AppShell requiredRole="NURSE">
      <NurseAppointmentsView />
    </AppShell>
  );
}
