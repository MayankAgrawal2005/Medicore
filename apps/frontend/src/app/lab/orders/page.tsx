import { AppShell } from '../../../components/AppShell';
import { LabOrdersView } from '../../../components/workspaces/LabViews';

export default function LabOrdersPage() {
  return (
    <AppShell requiredRole="LAB_TECHNICIAN">
      <LabOrdersView />
    </AppShell>
  );
}
