import { AppShell } from '../../../components/AppShell';
import { DoctorEncountersView } from '../../../components/workspaces/DoctorViews';

export default function DoctorEncountersPage() {
  return (
    <AppShell requiredRole="DOCTOR">
      <DoctorEncountersView />
    </AppShell>
  );
}
