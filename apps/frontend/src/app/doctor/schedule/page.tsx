import { AppShell } from '../../../components/AppShell';
import { DoctorScheduleView } from '../../../components/workspaces/DoctorViews';

export default function DoctorSchedulePage() {
  return (
    <AppShell requiredRole="DOCTOR">
      <DoctorScheduleView />
    </AppShell>
  );
}
