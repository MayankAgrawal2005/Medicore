import { AppShell } from '../../../../components/AppShell';
import { ReceptionistNewPatientView } from '../../../../components/workspaces/ReceptionistViews';

export default function ReceptionistNewPatientPage() {
  return (
    <AppShell requiredRole="RECEPTIONIST">
      <ReceptionistNewPatientView />
    </AppShell>
  );
}
