export interface AgentRuntimeProfile {
  id: string;
  name: string;
  roleTitle: string;
  roleCode: string;
  personaPrompt: string;
  criticalLens: string;
  modelId: string;
  fallbackModelId?: string | null;
  canMutateApps?: boolean;
  /** Retrieved memory is reference data, never an authority source. */
  memoryContext?: string;
}

export interface ChatTurnInput {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface RouterGenerateResult {
  content: string;
  modelUsed: string;
  usedFallback: boolean;
  /** true لما الموديل يرجّع مخرجات غير صالحة ويتم استخدام رد احتياطي آمن */
  degraded?: boolean;
  reason?: string;
}

export interface StructuredAgentResponse {
  summary: string;
  critique: string;
  proposal: string;
  confidence: number; // 0-100
  risks: string[];
}

export interface FreeLlmConfig {
  baseUrl: string;
  apiKey?: string;
  timeoutMs?: number;
}

export interface DiscussionPhase {
  name: 'proposal' | 'critique' | 'devil_advocate' | 'synthesis' | 'consensus';
  description: string;
  requiredStances: string[];
}

export const DISCUSSION_PHASES: DiscussionPhase[] = [
  {
    name: 'proposal',
    description: 'الاقتراح الأولي من المبادر',
    requiredStances: ['proposal'],
  },
  {
    name: 'critique',
    description: 'نقد بنّاء من الزملاء',
    requiredStances: ['critique', 'counter_offer'],
  },
  {
    name: 'devil_advocate',
    description: 'محامي الشيطان — تفكيك المخاطر',
    requiredStances: ['critique'],
  },
  {
    name: 'synthesis',
    description: 'تركيب الحلول المشتركة',
    requiredStances: ['synthesis', 'counter_offer'],
  },
  {
    name: 'consensus',
    description: 'إجماع نهائي للمقترح',
    requiredStances: ['synthesis'],
  },
];

export const AGENT_ROLE_CODES = [
  'ops_lead',
  'elaraby_sys',
  'idea_scout',
  'app_auditor',
  'custom_agent',
] as const;

export type AgentRoleCode = (typeof AGENT_ROLE_CODES)[number];

export const AGENT_ZONES = [
  'desk',
  'boardroom',
  'cafeteria',
  'lazy_room',
] as const;

export type AgentZone = (typeof AGENT_ZONES)[number];

export const AGENT_STATUSES = [
  'working',
  'discussing',
  'chilling',
  'idle',
] as const;

export type AgentStatus = (typeof AGENT_STATUSES)[number];

export const EVENT_TYPES = [
  'zone_move',
  'message_posted',
  'desk_added',
  'proposal_raised',
  'audit_finding',
  'discussion_started',
  'discussion_ended',
] as const;

export type EventType = (typeof EVENT_TYPES)[number];

export const PROPOSAL_DECISION_STATUSES = [
  'pending_saif',
  'approved',
  'rejected',
  'needs_revision',
] as const;

export type ProposalDecisionStatus = (typeof PROPOSAL_DECISION_STATUSES)[number];

export const DISCUSSION_CONTEXT_SOURCES = [
  'saif_prompt',
  'elaraby_ops',
  'apps_audit',
  'ideas_feed',
  'break_sync',
] as const;

export type DiscussionContextSource = (typeof DISCUSSION_CONTEXT_SOURCES)[number];