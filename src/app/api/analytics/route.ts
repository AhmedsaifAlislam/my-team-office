import { withApiMetrics } from '@/lib/observability/withApiMetrics';
import { NextRequest, NextResponse } from 'next/server';
import { and, desc, gte, isNotNull, sql } from 'drizzle-orm';
import { db } from '@/db';
import { agents, tasksV2, activityEvents, runtimeEventsV2, bridgeJobsV2, usageV2, requestMetricsV2 } from '@/db/schema';
import { requireFreshPermission, Permission } from '@/lib/auth/permissions';

export const dynamic = 'force-dynamic';

function rowsToCounts(rows: Array<{ status: string; count: number }>) {
  return Object.fromEntries(rows.map((row) => [row.status, Number(row.count)]));
}

async function getAnalytics(req: NextRequest) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_AGENTS);
  if (!auth.authorized) return auth.response!;

  const now = new Date();
  const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const since7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();

  try {
    const [
      agentRows,
      taskRows,
      runtimeRows,
      bridgeRows,
      usage24hRows,
      usage7dRows,
      modelRows,
      completedRows,
      activityRows,
      requestMetricRows,
    ] = await Promise.all([
      db.select({ status: agents.status, count: sql<number>`COUNT(*)` })
        .from(agents).groupBy(agents.status),
      db.select({ status: tasksV2.status, count: sql<number>`COUNT(*)` })
        .from(tasksV2).groupBy(tasksV2.status),
      db.select({ status: runtimeEventsV2.status, count: sql<number>`COUNT(*)` })
        .from(runtimeEventsV2).groupBy(runtimeEventsV2.status),
      db.select({ status: bridgeJobsV2.status, count: sql<number>`COUNT(*)` })
        .from(bridgeJobsV2).groupBy(bridgeJobsV2.status),
      db.select({
        promptTokens: sql<number>`COALESCE(SUM(${usageV2.promptTokens}), 0)`,
        completionTokens: sql<number>`COALESCE(SUM(${usageV2.completionTokens}), 0)`,
        costUsd: sql<number>`COALESCE(SUM(${usageV2.costUsd}), 0)`,
        requests: sql<number>`COUNT(*)`,
      }).from(usageV2).where(gte(usageV2.createdAt, since24h)),
      db.select({
        promptTokens: sql<number>`COALESCE(SUM(${usageV2.promptTokens}), 0)`,
        completionTokens: sql<number>`COALESCE(SUM(${usageV2.completionTokens}), 0)`,
        costUsd: sql<number>`COALESCE(SUM(${usageV2.costUsd}), 0)`,
        requests: sql<number>`COUNT(*)`,
      }).from(usageV2).where(gte(usageV2.createdAt, since7d)),
      db.select({
        model: usageV2.model,
        promptTokens: sql<number>`COALESCE(SUM(${usageV2.promptTokens}), 0)`,
        completionTokens: sql<number>`COALESCE(SUM(${usageV2.completionTokens}), 0)`,
        costUsd: sql<number>`COALESCE(SUM(${usageV2.costUsd}), 0)`,
        requests: sql<number>`COUNT(*)`,
      }).from(usageV2).where(gte(usageV2.createdAt, since7d))
        .groupBy(usageV2.model).orderBy(desc(sql<number>`SUM(${usageV2.costUsd})`)).limit(10),
      db.select({ count: sql<number>`COUNT(*)` }).from(tasksV2)
        .where(and(isNotNull(tasksV2.completedAt), gte(tasksV2.completedAt, since7d))),
      db.select({ count: sql<number>`COUNT(*)` }).from(activityEvents)
        .where(gte(activityEvents.createdAt, since24h)),
      db.select({ route: requestMetricsV2.route, method: requestMetricsV2.method, statusCode: requestMetricsV2.statusCode, durationMs: requestMetricsV2.durationMs })
        .from(requestMetricsV2).where(gte(requestMetricsV2.createdAt, since24h))
        .orderBy(desc(requestMetricsV2.createdAt)).limit(2000),
    ]);

    const [usage24h] = usage24hRows;
    const [usage7d] = usage7dRows;
    const [completedLast7d] = completedRows;
    const [activityLast24h] = activityRows;
    const groupedMetrics = new Map<string, Array<{ durationMs: number; statusCode: number }>>();
    for (const row of requestMetricRows) {
      const bucket = groupedMetrics.get(row.route) ?? [];
      bucket.push({ durationMs: Number(row.durationMs), statusCode: Number(row.statusCode) });
      groupedMetrics.set(row.route, bucket);
    }
    const percentile = (values: number[], p: number) => {
      if (!values.length) return 0;
      const sorted = [...values].sort((a, b) => a - b);
      return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
    };
    const routeLatency = Array.from(groupedMetrics.entries()).map(([route, rows]) => ({
      route,
      samples: rows.length,
      p50Ms: percentile(rows.map((row) => row.durationMs), 0.5),
      p95Ms: percentile(rows.map((row) => row.durationMs), 0.95),
      errors: rows.filter((row) => row.statusCode >= 500).length,
      errorRate: rows.filter((row) => row.statusCode >= 500).length / rows.length,
    })).sort((a, b) => b.p95Ms - a.p95Ms);

    const alerts: Array<{ severity: 'warning' | 'critical'; code: string; message: string }> = [];
    if (Number(runtimeRows.find((row) => row.status === 'dead')?.count ?? 0) > 0) {
      alerts.push({ severity: 'critical', code: 'RUNTIME_DEAD_LETTERS', message: 'توجد أحداث Runtime في قائمة الفشل النهائي' });
    }
    if (Number(bridgeRows.find((row) => row.status === 'failed')?.count ?? 0) > 0) {
      alerts.push({ severity: 'warning', code: 'BRIDGE_FAILED_JOBS', message: 'توجد مهام Bridge فاشلة تحتاج إلى مراجعة' });
    }
    for (const route of routeLatency) {
      if (route.samples >= 10 && route.p95Ms > 2000) {
        alerts.push({ severity: 'warning', code: 'API_P95_BUDGET_EXCEEDED', message: `تجاوز P95 حاجز 2000ms في ${route.route}` });
      }
      if (route.samples >= 20 && route.errorRate > 0.05) {
        alerts.push({ severity: 'critical', code: 'API_ERROR_RATE_HIGH', message: `معدل أخطاء 5xx أعلى من 5% في ${route.route}` });
      }
    }

    return NextResponse.json({
      ok: true,
      generatedAt: now.toISOString(),
      agents: { byStatus: rowsToCounts(agentRows) },
      tasks: { byStatus: rowsToCounts(taskRows), completedLast7d: Number(completedLast7d?.count ?? 0) },
      runtime: { byStatus: rowsToCounts(runtimeRows) },
      bridge: { byStatus: rowsToCounts(bridgeRows) },
      activity: { last24h: Number(activityLast24h?.count ?? 0) },
      requestLatency: { window: '24h', samples: requestMetricRows.length, routes: routeLatency },
      alerts,
      usage: {
        last24h: {
          promptTokens: Number(usage24h?.promptTokens ?? 0),
          completionTokens: Number(usage24h?.completionTokens ?? 0),
          costUsd: Number(usage24h?.costUsd ?? 0),
          requests: Number(usage24h?.requests ?? 0),
        },
        last7d: {
          promptTokens: Number(usage7d?.promptTokens ?? 0),
          completionTokens: Number(usage7d?.completionTokens ?? 0),
          costUsd: Number(usage7d?.costUsd ?? 0),
          requests: Number(usage7d?.requests ?? 0),
        },
        byModel: modelRows.map((row) => ({
          model: row.model,
          promptTokens: Number(row.promptTokens),
          completionTokens: Number(row.completionTokens),
          costUsd: Number(row.costUsd),
          requests: Number(row.requests),
        })),
      },
      measurementGaps: ['all_api_latency_coverage', 'retrieval_latency', 'render_performance'],
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[analytics] summary failed:', error);
    return NextResponse.json({ ok: false, error: 'ANALYTICS_UNAVAILABLE' }, { status: 500 });
  }
}

export const GET = withApiMetrics(getAnalytics);
