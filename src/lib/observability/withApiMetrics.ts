import { NextRequest, NextResponse } from 'next/server';
import { lt } from 'drizzle-orm';
import { db } from '@/db';
import { requestMetricsV2 } from '@/db/schema';
import { generateId } from '@/lib/utils';

type ApiHandler = (request: NextRequest, ...args: any[]) => Promise<NextResponse>;

const globalForMetrics = globalThis as typeof globalThis & { __requestMetricsPrunedAt?: number };
const METRIC_RETENTION_DAYS = 30;
const PRUNE_INTERVAL_MS = 6 * 60 * 60 * 1000;

function normalizeRoute(pathname: string): string {
  const parts = pathname.split('/');
  if (parts[1] === 'api' && parts[2] === 'agents' && parts.length === 5 && parts[4] === 'chat') {
    return '/api/agents/:id/chat';
  }
  if (parts[1] === 'api' && parts[2] === 'tasks' && parts.length === 4) {
    return '/api/tasks/:id';
  }
  if (parts[1] === 'api' && parts[2] === 'agents' && parts.length === 5 && parts[4] === 'windows') {
    return '/api/agents/:id/windows';
  }
  if (parts[1] === 'api' && parts[2] === 'bridge' && parts[3] === 'jobs' && parts.length === 6 && ['claim', 'result'].includes(parts[5])) {
    return `/api/bridge/jobs/:id/${parts[5]}`;
  }
  return pathname;
}

function safeCorrelationId(value: string | null): string | null {
  if (!value || value.length > 128 || !/^[a-zA-Z0-9._:-]+$/.test(value)) return null;
  return value;
}

async function pruneOldMetrics() {
  const now = Date.now();
  if (now - (globalForMetrics.__requestMetricsPrunedAt ?? 0) < PRUNE_INTERVAL_MS) return;
  const cutoff = new Date(now - METRIC_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  try {
    await db.delete(requestMetricsV2).where(lt(requestMetricsV2.createdAt, cutoff));
    globalForMetrics.__requestMetricsPrunedAt = now;
  } catch {
    console.error(JSON.stringify({ level: 'warn', event: 'request_metric_retention_failed' }));
  }
}

async function persistMetric(input: {
  method: string;
  route: string;
  statusCode: number;
  durationMs: number;
  correlationId: string | null;
}) {
  try {
    await db.insert(requestMetricsV2).values({
      id: generateId('req'),
      ...input,
      createdAt: new Date().toISOString(),
    });
    await pruneOldMetrics();
  } catch {
    // Telemetry must never replace the application response.
    console.error(JSON.stringify({
      level: 'warn',
      event: 'request_metric_write_failed',
      route: input.route,
      correlationId: input.correlationId,
    }));
  }
}

/** Record a bounded internal operation without request payloads or user-controlled labels. */
export async function recordInternalMetric(operation: 'memory_retrieval', durationMs: number, statusCode = 200) {
  await persistMetric({
    method: 'INTERNAL',
    route: `internal/${operation}`,
    statusCode,
    durationMs: Math.max(0, Math.round(durationMs)),
    correlationId: null,
  });
}

/** Persist selected route latency/status data and expose handler time via Server-Timing. */
export function withApiMetrics<T extends ApiHandler>(handler: T): T {
  return (async (request: NextRequest, ...args: any[]) => {
    const startedAt = performance.now();
    const route = normalizeRoute(new URL(request.url).pathname);
    const correlationId = safeCorrelationId(request.headers.get('x-correlation-id'));

    let response: NextResponse;
    try {
      response = await handler(request, ...args);
    } catch (error) {
      const durationMs = Math.max(0, Math.round(performance.now() - startedAt));
      await persistMetric({ method: request.method, route, statusCode: 500, durationMs, correlationId });
      throw error;
    }

    const durationMs = Math.max(0, Math.round(performance.now() - startedAt));
    await persistMetric({ method: request.method, route, statusCode: response.status, durationMs, correlationId });
    response.headers.set('server-timing', `app;dur=${durationMs}`);
    return response;
  }) as T;
}
