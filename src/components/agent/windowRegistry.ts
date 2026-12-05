export interface AgentWindowDefinition {
  id: string;
  title: string;
  icon: string;
  description: string;
  defaultVisible: boolean;
  defaultOrder: number;
}

// Metadata only: rendering and data loading live in AgentOfficeWindows.
export function getAgentWindowRegistry(): AgentWindowDefinition[] {
  return [
    { id: 'quick-actions', title: 'الإجراءات السريعة', icon: '⚡', description: 'اختصارات فعلية لملف الموظف ومحادثته', defaultVisible: true, defaultOrder: 0 },
    { id: 'stats-overview', title: 'نظرة عامة', icon: '📊', description: 'مؤشرات الموظف الحالية من سجل الوكيل', defaultVisible: true, defaultOrder: 1 },
    { id: 'recent-activity', title: 'النشاط الفعلي', icon: '📋', description: 'آخر الأحداث المسجلة لهذا الموظف', defaultVisible: true, defaultOrder: 2 },
  ];
}
