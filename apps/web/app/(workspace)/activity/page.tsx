import { ActivityScreen } from "@/components/screens/operations/activity-screen";
import { RequirePermission } from "@/components/ui/require-permission";

// E1: hidden in three places, like every restricted page: navigation (visibleTo), this guard, and the API route
export const metadata = { title: "Activity log" };

export default function ActivityPage() {
  return (
    <RequirePermission description="The activity log is kept for the Dean and Administrators." permission="ACTIVITY_VIEW">
      <ActivityScreen />
    </RequirePermission>
  );
}
