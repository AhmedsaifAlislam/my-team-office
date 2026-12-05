import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { requestMetricsV2 } from '@/db/schema';
import { generateId } from '@/lib/utils';

type ApiHandler = (request: NextRequest, ...args: any[]) => Promise<NextResponse>;

function normalizeRoute(pathname: string): string {
  return pathname
    .replace(/^\\/api\\/agents\\/[^/]+\\/chat$/, '/api/agents/:id/chat')
    .replace(/^\\/api\\/tasks\\/[^/]+$/, '/api/tasks/:id')
    .replace(/^\\/api\\/bridge\\/jobs\\/[^/]+\\/(claim|result)$/, '/api/bridge/jobs/:id/$1');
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
  } catch {
    // Telemetry must never turn a successful application response into a failure.
    console.error(JSON.stringify({
      level: 'warn',
      event: 'request_metric_write_failed',
      route: input.route,
      correlationId: input.correlationId,
    }));
  }
}

/** Wrap a route handler with persisted duration/status metrics and Server-Timing. */
export function withApiMetrics<T extends ApiHandler>(handler: T): T {
  return (async (request: NextRequest, ...args: any[]) => {
    const startedAt = performance.now();
    const route = normalizeRoute(new URL(request.url).pathname);
    const correlationId = request.headers.get('x-correlation-id');

    let response: NextResponse;
    try {
      response = await handler(request, ...args);
    } catch (error) {
      const durationMs = Math.max(0, Math.round(performance.now() - startedAt));
      await persistMetric({
        method: request.method,
        route,
        statusCode: 500,
        durationMs,
        correlationId,
      });
      throw error;
    }

    const durationMs = Math.max(0, Math.round(performance.now() - startedAt));
    await persistMetric({
      method: request.method,
      route,
      statusCode: response.status,
      durationMs,
      correlationId,
    });
    response.headers.set('server-timing', `app;dur=${durationMs}`);
    return response;
  }) as T;
}
