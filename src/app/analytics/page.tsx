'use client';

import { useCallback, useEffect, useState } from 'react';

type Counts = Record<string, number>;
interface MetricWindow {
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
  requests: number;
}
interface Analytics {
  generatedAt: string;
  agents: { byStatus: Counts };
  tasks: { byStatus: Counts; completedLast7d: number };
  runtime: { byStatus: Counts };
  bridge: { byStatus: Counts };
  activity: { last24h: number };
  requestLatency: { window: string; samples: number; routes: Array<{ route: string; samples: number; p50Ms: number; p95Ms: number; errors: number; errorRate: number }> };
  alerts: Array<{ severity: 'warning' | 'critical'; code: string; message: string }>;
  usage: { last24h: MetricWindow; last7d: MetricWindow; byModel: Array<MetricWindow & { model: string }> };
  measurementGaps: string[];
}

const STATUS_LABELS: Record<string, string> = {
  working: 'يعمل', idle: 'منتظر', discussing: 'في اجتماع', chilling: 'استراحة',
  offline: 'غير متصل', INBOX: 'الوارد', ASSIGNED: 'مُسندة', IN_PROGRESS: 'قيد التنفيذ',
  BLOCKED: 'متوقفة', REVIEW: 'مراجعة', DONE: 'مكتملة', ARCHIVED: 'مؤرشفة',
  CANCELLED: 'ملغاة', pending: 'قيد الانتظار', processing: 'قيد المعالجة',
  completed: 'مكتمل', done: 'مكتمل', claimed: 'تم الاستلام', dead: 'فشل نهائي', failed: 'فشل', success: 'ناجح',
};

const number = (value: number) => new Intl.NumberFormat('ar-EG').format(value);
const usd = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 4 }).format(value);

function MetricCard({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="rounded-xl border border-border-primary bg-bg-secondary p-4 min-w-0">
      <p className="text-xs text-fg-tertiary">{label}</p>
      <p className="mt-2 text-2xl font-bold tabular-nums text-fg-primary break-words">{value}</p>
      {detail && <p className="mt-1 text-[11px] text-fg-secondary">{detail}</p>}
    </div>
  );
}

function StatusTable({ title, values }: { title: string; values: Counts }) {
  const entries = Object.entries(values).sort((a, b) => b[1] - a[1]);
  return (
    <section className="rounded-xl border border-border-primary bg-bg-secondary p-4 min-w-0">
      <h2 className="font-semibold text-sm mb-3">{title}</h2>
      {entries.length === 0 ? (
        <p className="text-xs text-fg-tertiary">لا توجد سجلات حتى الآن</p>
      ) : (
        <div className="space-y-2">
          {entries.map(([key, value]) => (
            <div key={key} className="flex items-center justify-between gap-3 text-xs">
              <span className="text-fg-secondary">{STATUS_LABELS[key] ?? key}</span>
              <span className="font-semibold tabular-nums">{number(value)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default function AnalyticsPage() {
  const [data, setData] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/analytics', { cache: 'no-store' });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.ok === false) {
        throw new Error(result.error === 'ANALYTICS_UNAVAILABLE' ? 'تعذر قراءة بيانات التشغيل' : result.error || 'غير مصرح بعرض تقارير الفريق');
      }
      setData(result as Analytics);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ أثناء تحميل التقارير');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 60000);
    return () => window.clearInterval(timer);
  }, [load]);

  const activeAgents = data
    ? Object.entries(data.agents.byStatus).filter(([status]) => !['offline', 'inactive'].includes(status.toLowerCase())).reduce((sum, [, count]) => sum + count, 0)
    : 0;
  const activeTasks = data
    ? Object.entries(data.tasks.byStatus).filter(([status]) => !['DONE', 'ARCHIVED', 'CANCELLED'].includes(status)).reduce((sum, [, count]) => sum + count, 0)
    : 0;
  const pendingRuntime = data
    ? (data.runtime.byStatus.pending ?? 0) + (data.runtime.byStatus.processing ?? 0)
    : 0;

  return (
    <main className="mx-auto w-full max-w-7xl space-y-5 p-4 md:p-6" dir="rtl">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-fg-primary">الأداء والتشغيل</h1>
          <p className="mt-1 text-sm text-fg-secondary">مؤشرات مستخرجة من سجلات المهام والاستخدام والنشاط والطابور</p>
        </div>
        <div className="flex items-center gap-2">
          {data?.generatedAt && <span className="text-[10px] text-fg-tertiary">آخر تحديث: {new Date(data.generatedAt).toLocaleTimeString('ar-EG')}</span>}
          <button type="button" onClick={() => void load()} disabled={loading} className="rounded-lg border border-border-primary px-3 py-2 text-xs hover:bg-bg-tertiary disabled:opacity-50">تحديث</button>
        </div>
      </header>

      {error && <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</div>}
      {loading && !data && <p className="text-sm text-fg-secondary">جارٍ تحميل مؤشرات التشغيل...</p>}

      {data && (
        <>
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <MetricCard label="الموظفون النشطون" value={number(activeAgents)} detail={`إجمالي ${number(Object.values(data.agents.byStatus).reduce((a, b) => a + b, 0))} موظف`} />
            <MetricCard label="المهام المفتوحة" value={number(activeTasks)} detail={`اكتملت ${number(data.tasks.completedLast7d)} خلال 7 أيام`} />
            <MetricCard label="أحداث الطابور النشطة" value={number(pendingRuntime)} detail={`فشل نهائي: ${number(data.runtime.byStatus.dead ?? 0)}`} />
            <MetricCard label="نشاط آخر 24 ساعة" value={number(data.activity.last24h)} detail="سجلات نشاط محفوظة" />
          </section>

          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <MetricCard label="طلبات النماذج – 24 ساعة" value={number(data.usage.last24h.requests)} detail={`${number(data.usage.last24h.promptTokens + data.usage.last24h.completionTokens)} إجمالي Token`} />
            <MetricCard label="تكلفة النماذج – 24 ساعة" value={usd(data.usage.last24h.costUsd)} detail="القيمة المسجلة في usage_v2" />
            <MetricCard label="طلبات النماذج – 7 أيام" value={number(data.usage.last7d.requests)} detail={`${number(data.usage.last7d.promptTokens + data.usage.last7d.completionTokens)} إجمالي Token`} />
            <MetricCard label="تكلفة النماذج – 7 أيام" value={usd(data.usage.last7d.costUsd)} detail="القيمة المسجلة في usage_v2" />
          </section>

          <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            <StatusTable title="حالة الموظفين" values={data.agents.byStatus} />
            <StatusTable title="دورة حياة المهام" values={data.tasks.byStatus} />
            <StatusTable title="طابور التشغيل" values={data.runtime.byStatus} />
            <StatusTable title="تكاملات الجسر" values={data.bridge.byStatus} />
          </section>

          <section className="rounded-xl border border-border-primary bg-bg-secondary p-4">
            <h2 className="font-semibold text-sm mb-3">تنبيهات التشغيل</h2>
            {data.alerts.length === 0 ? (
              <p className="text-xs text-fg-tertiary">لا توجد تنبيهات وفق حدود القياس الحالية</p>
            ) : (
              <div className="space-y-2">
                {data.alerts.map((alert) => (
                  <div key={alert.code + alert.message} role="status" className={`rounded-lg border px-3 py-2 text-xs ${alert.severity === 'critical' ? 'border-rose-500/30 bg-rose-500/10 text-rose-300' : 'border-amber-500/30 bg-amber-500/10 text-amber-200'}`}>
                    <span className="font-semibold">{alert.code}</span>
                    <span className="mr-2">{alert.message}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-border-primary bg-bg-secondary p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h2 className="font-semibold text-sm">زمن استجابة المسارات المراقبة – آخر 24 ساعة</h2>
              <span className="text-[10px] text-fg-tertiary">عينات محفوظة: {number(data.requestLatency.samples)} (آخر 2000 سجل كحد أقصى)</span>
            </div>
            {data.requestLatency.routes.length === 0 ? <p className="text-xs text-fg-tertiary">لم تُجمع عينات بعد. ستظهر القياسات بعد استخدام المسارات التي تم تفعيل instrumentation لها.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] text-xs text-right">
                  <thead className="text-fg-tertiary border-b border-border-primary"><tr><th className="py-2">المسار</th><th className="py-2">العينات</th><th className="py-2">P50</th><th className="py-2">P95</th><th className="py-2">أخطاء 5xx</th></tr></thead>
                  <tbody>{data.requestLatency.routes.map((row) => <tr key={row.route} className="border-b border-border-primary/60"><td className="py-2 font-mono" dir="ltr">{row.route}</td><td className="py-2 tabular-nums">{number(row.samples)}</td><td className="py-2 tabular-nums">{number(row.p50Ms)} ms</td><td className="py-2 tabular-nums">{number(row.p95Ms)} ms</td><td className="py-2 tabular-nums">{number(row.errors)} ({(row.errorRate * 100).toFixed(1)}%)</td></tr>)}</tbody>
                </table>
              </div>
            )}
          </section>

          <section className="rounded-xl border border-border-primary bg-bg-secondary p-4">
            <h2 className="font-semibold text-sm mb-3">استهلاك النماذج – آخر 7 أيام</h2>
            {data.usage.byModel.length === 0 ? (
              <p className="text-xs text-fg-tertiary">لا توجد بيانات استخدام مسجلة خلال الفترة</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-xs text-right">
                  <thead className="text-fg-tertiary border-b border-border-primary">
                    <tr><th className="py-2">النموذج</th><th className="py-2">الطلبات</th><th className="py-2">Prompt Tokens</th><th className="py-2">Completion Tokens</th><th className="py-2">التكلفة</th></tr>
                  </thead>
                  <tbody>
                    {data.usage.byModel.map((row) => (
                      <tr key={row.model} className="border-b border-border-primary/60">
                        <td className="py-2 font-medium">{row.model}</td>
                        <td className="py-2 tabular-nums">{number(row.requests)}</td>
                        <td className="py-2 tabular-nums">{number(row.promptTokens)}</td>
                        <td className="py-2 tabular-nums">{number(row.completionTokens)}</td>
                        <td className="py-2 tabular-nums">{usd(row.costUsd)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="rounded-xl border border-status-warning/30 bg-status-warning-bg/30 p-4">
            <h2 className="font-semibold text-sm">مؤشرات لم تُقَس بعد</h2>
            <p className="mt-1 text-xs text-fg-secondary">لن نعرض أرقامًا تقديرية على أنها قياسات حقيقية. ما زالت هذه القياسات تحتاج إلى instrumentation مستقل:</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {data.measurementGaps.map((key) => <span key={key} className="rounded-md border border-border-primary px-2 py-1 text-[10px] text-fg-secondary">{({ all_api_latency_coverage: 'تغطية قياس كل مسارات API', retrieval_latency: 'زمن استرجاع الذاكرة', render_performance: 'أداء الواجهة' } as Record<string, string>)[key] ?? key}</span>)}
            </div>
          </section>
        </>
      )}
    </main>
  );
}
