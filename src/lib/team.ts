export interface TeamMember {
  id: string;
  name: string;
  roleTitle: string;
  roleCode: string;
  color: string;
  status: string;
}

export const TEAM_MEMBERS: TeamMember[] = [
  { id: 'agent-nour', name: 'نور', roleTitle: 'قائدة العمليات', roleCode: 'OPS_LEAD', color: '#8b5cf6', status: 'working' },
  { id: 'agent-khalifa', name: 'خليفة', roleTitle: 'مهندس الأنظمة', roleCode: 'ELARABY_SYS', color: '#06b6d4', status: 'working' },
  { id: 'agent-zein', name: 'زين', roleTitle: 'كشافة الأفكار', roleCode: 'IDEA_SCOUT', color: '#f59e0b', status: 'chilling' },
  { id: 'agent-momen', name: 'مؤمن', roleTitle: 'مدقق التطبيقات', roleCode: 'APP_AUDITOR', color: '#22c55e', status: 'idle' },
];

/** API records already carry the canonical database ID; never replace it by a name-based legacy slug. */
export function getCanonicalAgentId(agent: { id: string; name: string }): string {
  return agent.id;
}
