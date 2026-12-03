import fs from 'node:fs';
import crypto from 'node:crypto';

export type StaffAgentId =
  | 'agent-nour'
  | 'agent-khalifa'
  | 'agent-zein'
  | 'agent-momen';

export const STAFF_AGENT_IDS: StaffAgentId[] = [
  'agent-nour',
  'agent-khalifa',
  'agent-zein',
  'agent-momen',
];

export interface LiveWorkspaceStats {
  pendingCount: number;
  pendingProposals: number;
  failedSyncs: number;
  recentIdeasCount: number;
}

export interface AgentContextSnapshot {
  agentId: StaffAgentId;
  zone: 'desk' | 'boardroom' | 'cafeteria' | 'lazy_room';
  statusLabel: string;
  summaryFact: string;
  proposedAction: string;
  riskLevel: 'low' | 'medium' | 'high';
}

export function buildAgentContext(
  agentId: StaffAgentId,
  stats: LiveWorkspaceStats
): AgentContextSnapshot {
  switch (agentId) {
    case 'agent-khalifa': {
      const hasIssue = stats.failedSyncs > 0;
      return {
        agentId,
        zone: 'desk',
        statusLabel: hasIssue ? 'يتابع تعثر مسار' : 'يراقب الالتقاط والحقن',
        summaryFact: `المهام المعلقة: ${stats.pendingCount}، تعثرات المزامنة/الحقن: ${stats.failedSyncs}.`,
        proposedAction: hasIssue
          ? 'رصد سبب تعثر المزامنة أو الحقن وتجهيز تنبيه عاجل لخليفة.'
          : 'مراجعة استقرار مسار السحب من الماسنجر وجاهزية الحقن في العربي ديف.',
        riskLevel: hasIssue ? 'medium' : 'low',
      };
    }

    case 'agent-nour': {
      const heavyQueue = stats.pendingCount >= 5;
      return {
        agentId,
        zone: 'boardroom',
        statusLabel: heavyQueue ? 'ينسق الأولويات' : 'يتابع المعلقات',
        summaryFact: `المهام غير المكتملة: ${stats.pendingCount}، والمقترحات بانتظار القرار: ${stats.pendingProposals}.`,
        proposedAction: heavyQueue
          ? 'إعادة ترتيب أولويات العناصر المعلقة لتقليل زمن الانتظار.'
          : 'مراجعة حالة التنفيذ اليومي وتحديث ملخص الأولويات.',
        riskLevel: heavyQueue ? 'medium' : 'low',
      };
    }

    case 'agent-zein': {
      return {
        agentId,
        zone: 'cafeteria',
        statusLabel: 'يغربل الأفكار والأدوات',
        summaryFact: `أفكار جديدة بانتظار الغربلة: ${stats.recentIdeasCount}، ومقترحات قيد التقييم: ${stats.pendingProposals}.`,
        proposedAction:
          'تقييم فرصة أتمتة أو أداة عملية ترفع كفاءة التنفيذ دون تعقيد إضافي.',
        riskLevel: 'low',
      };
    }

    case 'agent-momen': {
      const appsDir = 'E:\\My First Lap\\MY WORKE\\Apps';
      let entriesCount = 0;
      let sampleNames: string[] = [];
      let readable = true;

      try {
        if (fs.existsSync(appsDir)) {
          const items = fs.readdirSync(appsDir);
          entriesCount = items.length;
          sampleNames = items.slice(0, 4);
        } else {
          readable = false;
        }
      } catch {
        readable = false;
      }

      return {
        agentId,
        zone: 'lazy_room',
        statusLabel: 'يفحص Apps (قراءة فقط)',
        summaryFact: readable
          ? `فحص قراءة فقط لمجلد Apps: ${entriesCount} عنصر (${sampleNames.join('، ') || 'فارغ'}).`
          : 'تعذر قراءة مجلد Apps أثناء الفحص التلقائي.',
        proposedAction: readable
          ? 'تسجيل ملاحظة تدقيق أولية حول تنظيم أو ثغرات التطبيقات دون أي تعديل مباشر.'
          : 'التحقق من مسار الصلاحيات للقراءة فقط على مجلد Apps.',
        riskLevel: readable ? 'low' : 'medium',
      };
    }
  }
}

export function createActivityId(): string {
  return `act_${crypto.randomUUID().slice(0, 12)}`;
}
