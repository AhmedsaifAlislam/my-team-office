'use client';

import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/DesignSystem';

export default function AnalyticsPage() {
  return (
    <div className="container mx-auto p-4 md:p-6 space-y-6" dir="rtl">
      <div>
        <h1 className="text-xl font-bold text-fg-primary">الأداء والتقارير</h1>
        <p className="text-sm text-fg-secondary">تحليل أداء الوكلاء، معدل اتخاذ القرار، واستهلاك الموارد</p>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm text-fg-tertiary">إجمالي القرارات</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold text-brand-primary">0</p>
            <p className="text-[10px] text-success mt-1">↑ 0% عن الشهر الماضي</p>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader>
            <CardTitle className="text-sm text-fg-tertiary">معدل استجابة الوكلاء</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold text-brand-secondary">0.0s</p>
            <p className="text-[10px] text-fg-tertiary mt-1">تحليل اللحظي</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm text-fg-tertiary">كفاءة التشغيل</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold text-fg-primary">100%</p>
            <p className="text-[10px] text-success mt-1">النظام مستقر</p>
          </CardContent>
        </Card>
      </div>

      <Card className="p-12 text-center text-fg-tertiary border-dashed">
        <p>جاري تطوير وحدة التحليلات المتقدمة...</p>
      </Card>
    </div>
  );
}
