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

/** Resolve profile URLs to canonical agent IDs when legacy slugs are present. */
export function getCanonicalAgentId(agent: { id: string; name: string }): string {
  const normalizedName = agent.name.trim().toLocaleLowerCase();
  const canonical = TEAM_MEMBERS.find(
    (member) =>
      member.id === agent.id ||
      member.name.trim().toLocaleLowerCase() === normalizedName,
  );
  return canonical?.id ?? agent.id;
}
