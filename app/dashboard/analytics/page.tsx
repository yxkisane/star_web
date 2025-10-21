export const metadata = { title: "分析" };
import WeeklyWorkCharts from "@/app/dashboard/analytics/weekly-charts";
import { ResponsivePageHeader } from '@/components/layout/responsive-page-header';
export default function AnalyticsPage() {
  return (
    <div className="space-y-4 md:space-y-6">
      <ResponsivePageHeader title="分析" description={<p className="text-muted-foreground">按星期查看四类作图数据趋势。</p>} />
      <WeeklyWorkCharts />
    </div>
  );
}
