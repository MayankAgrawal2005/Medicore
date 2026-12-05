import { AppShell } from '../../components/AppShell';
import { LabOverview } from '../../components/workspaces/LabViews';

export default function LabHomePage() {
  return (
    <AppShell requiredRole="LAB_TECHNICIAN">
      <LabOverview />
    </AppShell>
  );
}
