import { NextResponse } from 'next/server';
import { asc, desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { agents, discussions, discussionMessages as messages, activityEvents } from '@/db/schema';
import { generateForAgent } from '@/lib/ai/router';
import {
  buildFallbackReply,
  cleanReply,
  clipText,
  isDegenerateReply,
  normalizeUserInput,
} from '@/lib/ai/guardrails';
import { requirePermission, Permission } from '@/lib/auth/permissions';
import { requireCanonicalAgentId, agentHasPermission } from '@/lib/auth/identity';
import { generateId } from '@/lib/utils';
import { getAgentProjectIds, retrieveAgentMemories } from '@/lib/memory/service';

export async function GET(req: Request) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const allDiscussions = await db
      .select()
      .from(discussions)
      .orderBy(desc(discussions.createdAt));
    const allMessages = await db.select().from(messages).orderBy(asc(messages.createdAt));
    const session = auth.session!;

    const visibleDiscussionIds = new Set<string>();
    if (session.userType === 'owner' || session.userType === 'system') {
      for (const discussion of allDiscussions) visibleDiscussionIds.add(discussion.id);
    } else {
      if (session.userType !== 'agent') {
        return NextResponse.json({ error: 'Discussion access forbidden' }, { status: 403 });
      }
      const canonicalAgentId = await requireCanonicalAgentId(session.userId);
      for (const discussion of allDiscussions) {
        if (discussion.initiatorId === canonicalAgentId) visibleDiscussionIds.add(discussion.id);
      }
      for (const message of allMessages) {
        if (message.agentId === canonicalAgentId) visibleDiscussionIds.add(message.discussionId);
      }
    }

    const visibleMessages = allMessages.filter((message) => visibleDiscussionIds.has(message.discussionId));
    const discussionRows = allDiscussions
      .filter((discussion) => visibleDiscussionIds.has(discussion.id))
      .map((discussion) => {
        const discussionMessages = visibleMessages.filter((message) => message.discussionId === discussion.id);
        const participantIds = new Set<string>([discussion.initiatorId]);
        for (const message of discussionMessages) {
          if (message.agentId) participantIds.add(message.agentId);
        }
        return {
          ...discussion,
          title: discussion.title || discussion.topic,
          participants: [...participantIds].join(','),
          messageCount: discussionMessages.length,
        };
      });

    return NextResponse.json({ discussions: discussionRows, messages: visibleMessages });
  } catch (error) {
    return NextResponse.json(
      { error: 'فشل جلب النقاشات', details: String(error) },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = requirePermission(req as any, Permission.CAN_MANAGE_DISCUSSIONS);
  if (!auth.authorized) return auth.response!;

  try {
    const session = auth.session!;
    if (session.userType !== 'owner' && session.userType !== 'system' && session.userType !== 'agent') {
      return NextResponse.json({ ok: false, error: 'DISCUSSION_CREATE_FORBIDDEN' }, { status: 403 });
    }
    const body = (await req.json().catch(() => ({}))) as {
      title?: unknown;
      topic?: unknown;
      contextSource?: unknown;
      locationZone?: unknown;
      participantIds?: unknown;
      participants?: unknown;
    };

    const title = normalizeUserInput(body.title ?? body.topic, 160);
    const topic = normalizeUserInput(body.topic ?? body.title, 2000);
    if (!title || !topic) {
      return NextResponse.json({ error: 'عنوان النقاش وموضوعه مطلوبان' }, { status: 400 });
    }

    const rawParticipants = Array.isArray(body.participantIds)
      ? body.participantIds
      : Array.isArray(body.participants)
        ? body.participants
        : [];
    if (rawParticipants.length === 0 || rawParticipants.some((id) => typeof id !== 'string' || !id.trim())) {
      return NextResponse.json({ error: 'اختر موظفًا واحدًا على الأقل للمشاركة' }, { status: 400 });
    }
    const requestedIds = [...new Set((rawParticipants as string[]).map((id) => id.trim()))];
    if (requestedIds.length > 6) {
      return NextResponse.json({ error: 'DISCUSSION_MAX_6_PARTICIPANTS' }, { status: 400 });
    }
    const canonicalIds = await Promise.all(requestedIds.map(async (id) => {
      try { return await requireCanonicalAgentId(id); }
      catch { return null; }
    }));
    if (canonicalIds.some((id) => !id)) {
      return NextResponse.json({ error: 'أحد المشاركين المحددين غير موجود' }, { status: 422 });
    }
    const normalizedIds = [...new Set(canonicalIds as string[])];
    const team = await db.select().from(agents).orderBy(asc(agents.createdAt));
    const selectedAgents = normalizedIds
      .map((id) => team.find((agent) => agent.id === id))
      .filter((agent): agent is (typeof team)[number] => Boolean(agent));

    if (selectedAgents.length !== normalizedIds.length) {
      return NextResponse.json({ error: 'أحد المشاركين المحددين غير موجود' }, { status: 422 });
    }

    const now = new Date().toISOString();
    const discussionId = generateId('disc');
    const requestedZone = typeof body.locationZone === 'string' ? body.locationZone.trim() : '';
    const zone = requestedZone || 'boardroom';
    if (!['boardroom', 'desk', 'cafeteria', 'lazy_room'].includes(zone)) {
      return NextResponse.json({ ok: false, error: 'INVALID_DISCUSSION_ZONE' }, { status: 400 });
    }

    const pendingDiscussion = {
      id: discussionId,
      title,
      topic,
      contextSource: typeof body.contextSource === 'string' ? body.contextSource : 'owner_created',
      locationZone: zone,
      status: 'open',
      currentPhase: 'proposal',
      initiatorId: selectedAgents[0].id,
      createdAt: now,
      updatedAt: now,
    };

    const pendingMessages: Array<typeof messages.$inferInsert> = [];
    const threadLog: Array<{ speaker: string; role: string; text: string }> = [];
    let previousMessageId: string | null = null;
    let sequence = 0;

    for (const member of selectedAgents) {
      const priorContext = threadLog.length === 0
        ? `عنوان النقاش: "${title}"\nالموضوع المطروح: "${topic}". قدم تقييمك من زاوية دورك، اذكر الثغرات أو المخاطر الواقعية، ثم اقترح خطوة عملية.`
        : [
            `عنوان النقاش: "${title}"`,
            `الموضوع: "${topic}"`,
            'آراء الزملاء السابقة في الجلسة:',
            ...threadLog.map((item) => `- ${item.speaker} (${item.role}): ${item.text}`),
            'ردّ بنقد بنّاء أو تعقيب أو إضافة عملية من زاويتك الخاصة دون تكرار حرفي لكلامهم.',
          ].join('\n');

      let replyText = '';
      let degraded = false;
      try {
        let memoryContext = '';
        try {
          const [projectIds, canManageShared] = await Promise.all([
            getAgentProjectIds(member.id),
            agentHasPermission(member.id, Permission.CAN_MANAGE_AGENTS),
          ]);
          memoryContext = (await retrieveAgentMemories({ agentId: member.id, isOwner: false, canManageShared, projectIds }, topic)).context;
        } catch (memoryError) {
          console.warn(`[discussions] memory retrieval degraded for ${member.id}`, memoryError);
        }
        const result = await generateForAgent({ ...member, memoryContext }, [
          { role: 'user', content: clipText(priorContext, 3000) },
        ]);
        replyText = cleanReply(result.content, { maxChars: 1200 });
        degraded = Boolean(result.degraded) || isDegenerateReply(replyText, priorContext);
      } catch (error) {
        console.error(`[discussions] member ${member.id} failed`, error);
        degraded = true;
      }

      if (!replyText || degraded) {
        replyText = buildFallbackReply(member.name, 'weak');
        degraded = true;
      }

      const msgId = generateId('msg');
      sequence += 1;
      pendingMessages.push({
        id: msgId,
        discussionId,
        agentId: member.id,
        role: 'assistant',
        seq: sequence,
        replyToMessageId: previousMessageId,
        phase: threadLog.length === 0 ? 'proposal' : 'critique',
        stance: threadLog.length === 0 ? 'proposal' : 'critique',
        content: replyText,
        risksFound: JSON.stringify(degraded ? ['رد احتياطي'] : []),
        createdAt: new Date().toISOString(),
      });

      previousMessageId = msgId;
      threadLog.push({ speaker: member.name, role: member.roleTitle, text: replyText });
    }

    const updatedAt = new Date().toISOString();
    await db.transaction(async (tx) => {
      await tx.insert(discussions).values({ ...pendingDiscussion, updatedAt });
      if (pendingMessages.length) await tx.insert(messages).values(pendingMessages);
      await tx.insert(activityEvents).values({
        id: generateId('evt'),
        agentId: selectedAgents[0].id,
        eventType: 'discussion_created',
        zone,
        summary: `إنشاء نقاش "${title}" بمشاركة ${selectedAgents.length} موظفين`,
        payloadJson: JSON.stringify({ discussionId, title, participants: selectedAgents.map((agent) => agent.id) }),
        createdAt: updatedAt,
      });
    });

    const discussion = {
      id: discussionId,
      title,
      topic,
      status: 'open',
      participants: selectedAgents.map((agent) => agent.id).join(','),
      createdAt: now,
      updatedAt,
      messageCount: threadLog.length,
    };
    return NextResponse.json({ ok: true, discussion, messages: threadLog }, { status: 201 });
  } catch (error) {
    console.error('POST /api/discussions error:', error);
    return NextResponse.json(
      { ok: false, error: 'فشل تشغيل جلسة النقاش', details: String(error) },
      { status: 500 },
    );
  }
}
