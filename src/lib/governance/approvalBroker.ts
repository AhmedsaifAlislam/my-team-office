import { decideApproval, expireApproval } from "@/db";
import { hasSessionCapability, type AgentCapability } from "@/lib/governance/capabilities";

type ApprovalRecord = {
  id: string;
  type: string;
  orderId: string | null;
  status: string;
  risk: string;
  createdAt: string;
  expiresAt: string | null;
};

type ApprovalPrincipal = {
  userType: string;
  userId: string;
};

type ApprovalPolicy = {
  capability: AgentCapability;
  minimumRisk: 'low' | 'medium' | 'high' | 'critical';
  resource: (approval: ApprovalRecord) => string | null;
};

/**
 * Central policy registry for human/agent approval decisions.
 *
 * Unknown approval types intentionally have no policy and are denied.
 * Add a new type only after its target identity, capability, and resource
 * scope have been explicitly defined and reviewed.
 */
const APPROVAL_POLICIES: Readonly<Record<string, ApprovalPolicy>> = {
  order_review: {
    capability: "orders.approve",
    minimumRisk: "medium",
    resource: (approval) => approval.orderId ? `orders/${approval.orderId}/approve` : null,
  },
  erp_injection: {
    capability: "orders.approve",
    minimumRisk: "high",
    resource: (approval) => approval.orderId ? `orders/${approval.orderId}/approve` : null,
  },
};

export type ApprovalBrokerResult =
  | { ok: true; approval: Awaited<ReturnType<typeof decideApproval>> }
  | { ok: false; reason: "UNSUPPORTED_APPROVAL_TARGET" | "APPROVAL_CAPABILITY_NOT_GRANTED" | "APPROVAL_ALREADY_DECIDED" | "APPROVAL_DECISION_CONFLICT" | "APPROVAL_RISK_INVALID" | "APPROVAL_RISK_UNDERCLASSIFIED" | "APPROVAL_EXPIRED" };

export async function decideApprovalViaBroker(input: {
  approval: ApprovalRecord;
  principal: ApprovalPrincipal;
  decision: "approved" | "rejected";
  note?: string;
}): Promise<ApprovalBrokerResult> {
  if (input.approval.status !== "pending") {
    return { ok: false, reason: "APPROVAL_ALREADY_DECIDED" };
  }

  const policy = APPROVAL_POLICIES[input.approval.type];
  const resource = policy?.resource(input.approval) ?? null;
  if (!policy || !resource) {
    return { ok: false, reason: "UNSUPPORTED_APPROVAL_TARGET" };
  }

  const riskRank = { low: 0, medium: 1, high: 2, critical: 3 } as const;
  if (!(input.approval.risk in riskRank)) {
    return { ok: false, reason: "APPROVAL_RISK_INVALID" };
  }
  if (riskRank[input.approval.risk as keyof typeof riskRank] < riskRank[policy.minimumRisk]) {
    return { ok: false, reason: "APPROVAL_RISK_UNDERCLASSIFIED" };
  }

  const ttlMs: Record<keyof typeof riskRank, number> = {
    low: 7 * 24 * 60 * 60 * 1000,
    medium: 72 * 60 * 60 * 1000,
    high: 24 * 60 * 60 * 1000,
    critical: 4 * 60 * 60 * 1000,
  };
  const createdAtMs = Date.parse(input.approval.createdAt);
  const fallbackExpiry = Number.isFinite(createdAtMs)
    ? new Date(createdAtMs + ttlMs[input.approval.risk as keyof typeof riskRank]).toISOString()
    : new Date(0).toISOString();
  const expiresAt = input.approval.expiresAt ?? fallbackExpiry;
  if (!Number.isFinite(Date.parse(expiresAt)) || Date.parse(expiresAt) <= Date.now()) {
    await expireApproval(input.approval.id);
    return { ok: false, reason: "APPROVAL_EXPIRED" };
  }

  const authorized = await hasSessionCapability(
    input.principal,
    policy.capability,
    resource,
  );
  if (!authorized) {
    return { ok: false, reason: "APPROVAL_CAPABILITY_NOT_GRANTED" };
  }

  const approval = await decideApproval(
    input.approval.id,
    input.decision,
    input.principal.userId,
    input.note,
  );
  if (!approval) {
    return { ok: false, reason: "APPROVAL_DECISION_CONFLICT" };
  }

  return { ok: true, approval };
}
