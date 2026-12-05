import { AppShell } from '../../../components/AppShell';
import { AdminAnalyticsView } from '../../../components/workspaces/AdminViews';

export default function AdminAnalyticsPage() {
  return (
    <AppShell requiredRole="HOSPITAL_ADMIN">
      <AdminAnalyticsView />
    </AppShell>
  );
}
