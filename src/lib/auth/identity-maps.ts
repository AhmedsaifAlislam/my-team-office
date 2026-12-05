import { LEGACY_AGENT_IDS, SYSTEM_AGENT_IDS } from './constants';

/** Canonical identity map shared by auth resolution and legacy data recovery. */
export const LEGACY_TO_CANONICAL: Record<string, string> = {
  [LEGACY_AGENT_IDS.NOUR]: SYSTEM_AGENT_IDS.OPS,
  [LEGACY_AGENT_IDS.KHALIFA]: SYSTEM_AGENT_IDS.SULTAN,
  [LEGACY_AGENT_IDS.ZEIN]: 'agent-zein',
  [LEGACY_AGENT_IDS.MOMEN]: 'agent-momen',
};

export const LEGACY_NAME_MAP: Record<string, string> = {
  [LEGACY_AGENT_IDS.NOUR]: 'نور',
  [LEGACY_AGENT_IDS.KHALIFA]: 'خليفة',
  [LEGACY_AGENT_IDS.ZEIN]: 'زين',
  [LEGACY_AGENT_IDS.MOMEN]: 'مؤمن',
};

export function canonicalAgentId(inputId: string): string {
  return LEGACY_TO_CANONICAL[inputId] ?? inputId;
}
