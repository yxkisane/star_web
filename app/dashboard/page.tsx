export const metadata = { title: "仪表盘概览" };
import OverviewMetrics from "./overview-metrics";
import { ResponsivePageHeader } from '@/components/layout/responsive-page-header';

export default function DashboardPage() {
  return (
    <div className="space-y-4 md:space-y-6">
      <ResponsivePageHeader title="仪表盘概览" />
      <OverviewMetrics />
    </div>
  );
}
