import { decideApproval } from "@/db";
import { hasSessionCapability, type AgentCapability } from "@/lib/governance/capabilities";

type ApprovalRecord = {
  id: string;
  type: string;
  orderId: string | null;
  status: string;
};

type ApprovalPrincipal = {
  userType: string;
  userId: string;
};

type ApprovalPolicy = {
  capability: AgentCapability;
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
    resource: (approval) => approval.orderId ? `orders/${approval.orderId}/approve` : null,
  },
  erp_injection: {
    capability: "orders.approve",
    resource: (approval) => approval.orderId ? `orders/${approval.orderId}/approve` : null,
  },
};

export type ApprovalBrokerResult =
  | { ok: true; approval: Awaited<ReturnType<typeof decideApproval>> }
  | { ok: false; reason: "UNSUPPORTED_APPROVAL_TARGET" | "APPROVAL_CAPABILITY_NOT_GRANTED" | "APPROVAL_ALREADY_DECIDED" | "APPROVAL_DECISION_CONFLICT" };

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
