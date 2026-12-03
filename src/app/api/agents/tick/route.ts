import { NextResponse } from 'next/server';
import { eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { agents, activityEvents } from '@/db/schema';
import { agentActivitiesV2 } from '@/db/schema/activities';
import {
  STAFF_AGENT_IDS,
  buildAgentContext,
  createActivityId,
  type LiveWorkspaceStats,
} from '@/lib/ai/autonomous';
import { cleanReply, isDegenerateReply } from '@/lib/ai/guardrails';
import { callFreeLlmWithFallback } from '@/lib/ai/freellm';

const TICK_MIN_INTERVAL_MS = 90_000;
let lastTickStartedAt = 0;

export async function POST() {
  try {
    const startedAt = Date.now();

    // حماية من تكرار النبضة عند فتح أكثر من تبويب أو إعادة تركيب المكوّن.
    if (startedAt - lastTickStartedAt < TICK_MIN_INTERVAL_MS) {
      return NextResponse.json({ ok: true, skipped: true, reason: 'throttled' });
    }
    lastTickStartedAt = startedAt;

    try {
      const lastRows = await db.all<{ last: string | null }>(
        sql`SELECT MAX(created_at) AS last FROM agent_activities_v2 WHERE kind = 'autonomous_tick'`
      );
      const lastAt = lastRows?.[0]?.last ? Date.parse(lastRows[0].last) : 0;
      if (lastAt && startedAt - lastAt < TICK_MIN_INTERVAL_MS) {
        return NextResponse.json({ ok: true, skipped: true, reason: 'throttled' });
      }
    } catch {
      // تجاهل فشل قراءة وقت آخر نبضة واستمر.
    }

    let pendingTasks = 0;
    let pendingProposals = 0;
    let failedSyncs = 0;
    let recentIdeasCount = 0;

    try {
      const rows = await db.all<{ cnt: number }>(
        sql`SELECT COUNT(*) as cnt FROM tasks WHERE status NOT IN ('DONE','ARCHIVED','COMPLETED','CANCELLED')`
      );
      pendingTasks = Number(rows?.[0]?.cnt ?? 0);
    } catch {
      pendingTasks = 0;
    }

    try {
      const rows = await db.all<{ cnt: number }>(
        sql`SELECT COUNT(*) as cnt FROM proposals_v2 WHERE decision_status IN ('pending_saif','needs_revision')`
      );
      pendingProposals = Number(rows?.[0]?.cnt ?? 0);
    } catch {
      pendingProposals = 0;
    }

    try {
      const rows = await db.all<{ cnt: number }>(
        sql`SELECT COUNT(*) as cnt FROM bridge_jobs WHERE status IN ('failed','error')`
      );
      failedSyncs = Number(rows?.[0]?.cnt ?? 0);
    } catch {
      failedSyncs = 0;
    }

    try {
      const rows = await db.all<{ cnt: number }>(
        sql`SELECT COUNT(*) as cnt FROM inbox_items WHERE status = 'new'`
      );
      recentIdeasCount = Number(rows?.[0]?.cnt ?? 0);
    } catch {
      recentIdeasCount = 0;
    }

    const stats: LiveWorkspaceStats = {
      pendingCount: pendingTasks + pendingProposals,
      pendingProposals,
      failedSyncs,
      recentIdeasCount,
    };

    const nowIso = new Date().toISOString();
    const tickItems = [];

    // تشغيل الأربعة بالتوازي لتقليل زمن الاستجابة الكلي.
    const results = await Promise.all(
      STAFF_AGENT_IDS.map(async (agentId) => {
        const snap = buildAgentContext(agentId, stats);
        let note = snap.proposedAction;

        try {
          const result = await callFreeLlmWithFallback(
            'auto',
            undefined,
            [
              {
                role: 'system',
                content:
                  'أنت موظف في مكتب افتراضي. اكتب جملة عربية واحدة كاملة فقط (10-25 كلمة) توضح ما رصدته أو ما ستفعله الآن. بدون مقدمات وبدون نجوم أو Markdown أو JSON.',
              },
              {
                role: 'user',
                content: `الوكيل: ${agentId}\nالحالة: ${snap.summaryFact}\nالإجراء المقترح: ${snap.proposedAction}`,
              },
            ],
            { temperature: 0.4, maxTokens: 200, timeoutMs: 8000 },
          );

          const content = cleanReply(result.content, { maxChars: 180 });
          const wordCount = content.split(/\s+/).filter(Boolean).length;
          if (content && !isDegenerateReply(content, snap.summaryFact) && wordCount >= 5 && wordCount <= 40) {
            note = content;
          }
        } catch {
          // عند تعذر الاتصال بالموديل نُبقي الإجراء المقترح الآمن.
        }

        const activityId = createActivityId();
        const summaryText = `${snap.summaryFact} — ${note}`;

        await db.insert(agentActivitiesV2).values({
          id: activityId,
          agentId,
          zone: snap.zone,
          kind: 'autonomous_tick',
          summary: summaryText,
          riskLevel: snap.riskLevel,
          createdAt: nowIso,
        });

        await db.insert(activityEvents).values({
          id: `evt-tick-${Date.now()}-${agentId}`,
          agentId,
          eventType: 'autonomous_tick',
          zone: snap.zone,
          summary: summaryText,
          payloadJson: JSON.stringify({ riskLevel: snap.riskLevel }),
          createdAt: nowIso,
        });

        try {
          await db
            .update(agents)
            .set({
              zone: snap.zone,
              status: snap.statusLabel,
              updatedAt: nowIso,
            })
            .where(eq(agents.id, agentId));
        } catch {
          // Ignore if columns differ
        }

        return {
          id: activityId,
          agentId,
          zone: snap.zone,
          summary: summaryText,
          riskLevel: snap.riskLevel,
        };
      }),
    );

    return NextResponse.json({
      ok: true,
      tickedAt: nowIso,
      activities: results,
    });
  } catch (error) {
    console.error('POST /api/agents/tick error:', error);
    return NextResponse.json(
      { ok: false, error: 'Failed to execute autonomous agent tick', details: String(error) },
      { status: 500 }
    );
  }
}
