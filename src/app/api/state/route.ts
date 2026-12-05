import { NextResponse } from "next/server";
import { getState } from "@/db";
import { requirePermission, Permission, sessionHasPermission } from "@/lib/auth/permissions";
import { requireCanonicalAgentId } from "@/lib/auth/identity";

export const dynamic = "force-dynamic";

function parseParticipants(value: string | null): string[] {
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

export async function GET(req: Request) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const session = auth.session!;
    const manager = session.userType === "owner" ||
      session.userType === "system" ||
      sessionHasPermission(session, Permission.CAN_MANAGE_AGENTS);
    const agentId = session.userType === "agent"
      ? await requireCanonicalAgentId(session.userId)
      : null;
    const state = await getState();

    const visibleAgents = manager ? state.agents : state.agents.map((agent) => ({
      id: agent.id,
      name: agent.name,
      roleTitle: agent.roleTitle,
      roleCode: agent.roleCode,
      zone: agent.zone,
      status: agent.status,
      energy: agent.energy,
      morale: agent.morale,
      color: agent.color,
      createdAt: agent.createdAt,
      updatedAt: agent.updatedAt,
    }));

    const visibleChannels = manager ? state.channels : state.channels.filter((channel) =>
      channel.type === "team" ||
      channel.id === "team" ||
      (agentId !== null && parseParticipants(channel.participantIds).includes(agentId))
    );

    const visibleTasks = manager ? state.tasks : agentId
      ? state.tasks.filter((task) => task.assigneeId === agentId || task.createdBy === agentId)
      : [];

    const canReadOrders = manager ||
      sessionHasPermission(session, Permission.CAN_PREPARE_INJECTION) ||
      sessionHasPermission(session, Permission.CAN_INJECT);
    const canReadInbox = sessionHasPermission(session, Permission.CAN_READ_INBOX);
    const canReadApprovals = manager || sessionHasPermission(session, Permission.CAN_APPROVE);
    const canReadBridgeJobs = manager || sessionHasPermission(session, Permission.CAN_MANAGE_BRIDGE);

    return NextResponse.json({
      ok: true,
      agents: visibleAgents,
      channels: visibleChannels,
      orders: canReadOrders ? state.orders : [],
      approvals: canReadApprovals ? state.approvals : [],
      inbox: canReadInbox ? state.inbox : [],
      tasks: visibleTasks,
      bridgeJobs: canReadBridgeJobs ? state.bridgeJobs : [],
      stats: manager ? state.stats : { tokensToday: 0, costToday: 0 },
    });
  } catch (error) {
    console.error("[api/state] failed:", error);
    return NextResponse.json({ ok: false, error: "STATE_LOAD_FAILED" }, { status: 500 });
  }
}
