'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Button, Badge, Card, CardHeader, CardTitle, CardContent, Avatar, Input, Textarea, Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/DesignSystem';
import type { OfficeAgentItem } from '@/components/office/OfficeMap';
import { formatEventDateTime } from '@/lib/utils';
import { AgentOfficeWindows } from '@/components/agent/AgentOfficeWindows';

interface AgentDetail extends OfficeAgentItem {
  personaPrompt: string;
  criticalLens: string;
  fallbackModelId: string;
  canMutateApps: boolean;
  createdAt: string;
  updatedAt: string;
}

interface ActivityEvent {
  id: string;
  agentId: string;
  eventType: string;
  zone: string;
  summary: string;
  payloadJson: string;
  createdAt: string;
}

interface AgentMemory {
  id: string;
  agentId: string;
  scope: string;
  projectId: string | null;
  source: string;
  sourceRef: string | null;
  tags: string;
  kind: string;
  content: string;
  importance: number;
  status: string;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string | null;
}

// Helper functions (moved outside component for reuse)
function getZoneLabel(zone: string) {
  const labels: Record<string, string> = {
    desk: '🏠 المكتب',
    boardroom: '🤝 قاعة الاجتماعات',
    cafeteria: '☕ الكافيتريا',
    lazy_room: '🛋️ اللايزي روم',
  };
  return labels[zone] ?? zone;
}

// Activity Timeline Component with grouping and deduplication
function ActivityTimeline({ activities }: { activities: ActivityEvent[] }) {
  // Group activities by date
  const groupedActivities = activities.reduce((acc, event) => {
    const date = new Date(event.createdAt).toLocaleDateString('ar-EG', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    if (!acc[date]) acc[date] = [];
    acc[date].push(event);
    return acc;
  }, {} as Record<string, ActivityEvent[]>);

  // Deduplicate similar consecutive events (same type, zone, similar summary)
  const deduplicateEvents = (events: ActivityEvent[]) => {
    const result: ActivityEvent[] = [];
    let lastKey = '';
    
    for (const event of events) {
      // Create a key for deduplication: eventType + zone + first 50 chars of summary
      const key = `${event.eventType}-${event.zone}-${event.summary.slice(0, 50)}`;
      if (key !== lastKey) {
        result.push(event);
        lastKey = key;
      }
    }
    return result;
  };

  const getEventIcon = (eventType: string) => {
    const icons: Record<string, string> = {
      'zone_change': '📍',
      'task_started': '▶️',
      'task_completed': '✅',
      'message_sent': '💬',
      'message_posted': '💬',
      'meeting_started': '🤝',
      'meeting_ended': '🤝',
      'break_started': '☕',
      'break_ended': '⚡',
      'status_change': '🔄',
      'energy_change': '⚡',
      'morale_change': '💪',
      'proposal_created': '📋',
      'proposal_reviewed': '👁️',
      'audit_started': '🔍',
      'audit_completed': '✅',
      'idea_submitted': '💡',
      'tool_recommended': '🔧',
      'research_note': '📝',
      'sync_operation': '🔄',
      'path_tracking': '🛤️',
      'blocker_found': '🚧',
      'blocker_resolved': '✅',
    };
    return icons[eventType] ?? '📌';
  };

  const getEventBadgeVariant = (eventType: string): 'primary' | 'success' | 'warning' | 'error' | 'info' | 'default' | 'office' | 'khalifa' | 'nour' | 'processing' => {
    if (eventType.includes('completed') || eventType.includes('resolved') || eventType.includes('success')) return 'success';
    if (eventType.includes('failed') || eventType.includes('error') || eventType.includes('blocker')) return 'error';
    if (eventType.includes('warning') || eventType.includes('pending')) return 'warning';
    if (eventType.includes('meeting') || eventType.includes('sync') || eventType.includes('review')) return 'primary';
    if (eventType.includes('idea') || eventType.includes('research') || eventType.includes('tool')) return 'office';
    if (eventType.includes('audit') || eventType.includes('path')) return 'khalifa';
    if (eventType.includes('proposal') || eventType.includes('task')) return 'nour';
    return 'info';
  };

  return (
    <div className="divide-y divide-border-primary max-h-[600px] overflow-y-auto">
      {Object.entries(groupedActivities).map(([date, events]) => {
        const dedupedEvents = deduplicateEvents(events);
        const hiddenCount = events.length - dedupedEvents.length;
        
        return (
          <div key={date} className="border-b border-border-primary/50 last:border-0">
            {/* Date Header */}
            <div className="px-4 py-2 bg-bg-tertiary/30 sticky top-0 z-10">
              <p className="text-xs font-medium text-fg-tertiary flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-brand-primary" />
                {date}
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-bg-primary text-fg-secondary">
                  {dedupedEvents.length} حدث{hiddenCount > 0 ? ` (+${hiddenCount} مكرر)` : ''}
                </span>
              </p>
            </div>
            
            {/* Events */}
            <div className="divide-y divide-border-primary/50">
              {dedupedEvents.map((event) => (
                <div key={event.id} className="p-3 hover:bg-bg-tertiary/50 transition-colors">
                  <div className="flex items-start gap-3">
                    <div className="flex-shrink-0 w-8 h-8 rounded-full bg-bg-tertiary border border-border-primary flex items-center justify-center text-lg">
                      {getEventIcon(event.eventType)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start gap-2">
                        <p className="text-sm font-medium text-fg-primary flex-1">{event.summary}</p>
                        <Badge 
                          variant={getEventBadgeVariant(event.eventType)} 
                          size="sm"
                          className="flex-shrink-0 mt-0.5"
                        >
                          {event.eventType}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-fg-tertiary mt-1 flex items-center gap-2 flex-wrap">
                        <span>📍 {getZoneLabel(event.zone)}</span>
                        <span>•</span>
                        <span>{formatEventDateTime(event.createdAt)}</span>
                      </p>
                      {event.payloadJson && (
                        <details className="mt-2 group">
                          <summary className="text-[11px] text-fg-tertiary cursor-pointer flex items-center gap-1 hover:text-brand-primary transition-colors">
                            <span>عرض التفاصيل</span>
                            <svg className="w-3 h-3 group-open:rotate-180 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                            </svg>
                          </summary>
                          <pre className="mt-2 text-[10px] text-fg-secondary bg-bg-primary p-3 rounded border border-border-primary overflow-auto max-h-48">
                            {JSON.stringify(JSON.parse(event.payloadJson), null, 2)}
                          </pre>
                        </details>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function AgentWorkspacePage() {
  const params = useParams();
  const router = useRouter();
  const agentId = params.id as string;

  const [agent, setAgent] = useState<AgentDetail | null>(null);
  const [activities, setActivities] = useState<ActivityEvent[]>([]);
  const [memories, setMemories] = useState<AgentMemory[]>([]);
  const [canManageSharedMemory, setCanManageSharedMemory] = useState(false);
  const [memoryContent, setMemoryContent] = useState('');
  const [memoryKind, setMemoryKind] = useState('note');
  const [memoryImportance, setMemoryImportance] = useState('5');
  const [memoryScope, setMemoryScope] = useState('agent_private');
  const [memorySaving, setMemorySaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>('profile');

  useEffect(() => {
    if (agentId === 'saif-user') {
      router.replace('/');
      return;
    }
    loadAgentData();
  }, [agentId]);

  const loadAgentData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [agentRes, activitiesRes, memoriesRes] = await Promise.all([
        fetch(`/api/agents`, { cache: 'no-store' }),
        fetch(`/api/agents/activities?agentId=${agentId}&limit=50`, { cache: 'no-store' }),
        fetch(`/api/memories?agentId=${encodeURIComponent(agentId)}&limit=50`, { cache: 'no-store' }),
      ]);

      if (agentRes.ok) {
        const data = await agentRes.json();
        const foundAgent = data.agents?.find((a: AgentDetail) => a.id === agentId);
        if (foundAgent) {
          setAgent(foundAgent);
        } else {
          setError('لم يتم العثور على الموظف');
        }
      }

      if (activitiesRes.ok) {
        const activitiesData = await activitiesRes.json();
        setActivities(activitiesData.events ?? []);
      }
      if (memoriesRes.ok) {
        const memoryData = await memoriesRes.json();
        setMemories(memoryData.memories ?? []);
        setCanManageSharedMemory(Boolean(memoryData.canManageShared));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'فشل تحميل البيانات');
    } finally {
      setLoading(false);
    }
  };

  // تحديث صامت للحالة/النشاط
  const refreshLiveData = async () => {
    try {
      const [agentRes, activitiesRes, memoriesRes] = await Promise.all([
        fetch(`/api/agents`, { cache: 'no-store' }),
        fetch(`/api/agents/activities?agentId=${agentId}&limit=50`, { cache: 'no-store' }),
        fetch(`/api/memories?agentId=${encodeURIComponent(agentId)}&limit=50`, { cache: 'no-store' }),
      ]);

      if (agentRes.ok) {
        const data = await agentRes.json();
        const foundAgent = data.agents?.find((a: AgentDetail) => a.id === agentId);
        if (foundAgent) setAgent(foundAgent);
      }

      if (activitiesRes.ok) {
        const activitiesData = await activitiesRes.json();
        setActivities(activitiesData.events ?? []);
      }
      if (memoriesRes.ok) {
        const memoryData = await memoriesRes.json();
        setMemories(memoryData.memories ?? []);
        setCanManageSharedMemory(Boolean(memoryData.canManageShared));
      }
    } catch {
      // التحديث الدوري الصامت لا يجب أن يعطّل الصفحة.
    }
  };

  useEffect(() => {
    const refreshRequested = () => { void loadAgentData(); };
    window.addEventListener("agent-data-refresh", refreshRequested);
    return () => window.removeEventListener("agent-data-refresh", refreshRequested);
  }, [agentId]);

  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') void refreshLiveData();
    };
    const interval = window.setInterval(refreshIfVisible, 60_000);
    document.addEventListener('visibilitychange', refreshIfVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
  }, [agentId]);


  const handleCreateMemory = async (event: FormEvent) => {
    event.preventDefault();
    if (!memoryContent.trim() || memorySaving) return;
    setMemorySaving(true);
    setError(null);
    try {
      const response = await fetch('/api/memories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentId,
          scope: memoryScope,
          kind: memoryKind,
          content: memoryContent.trim(),
          importance: Number(memoryImportance),
          source: 'manual',
          tags: [],
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'تعذر حفظ الذاكرة');
      setMemoryContent('');
      const memoryResponse = await fetch(`/api/memories?agentId=${encodeURIComponent(agentId)}&limit=50`, { cache: 'no-store' });
      if (memoryResponse.ok) {
        const memoryData = await memoryResponse.json();
        setMemories(memoryData.memories ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ الذاكرة');
    } finally {
      setMemorySaving(false);
    }
  };

  const handleCorrectMemory = async (memoryId: string, content: string) => {
    if (!content.trim()) return;
    setError(null);
    try {
      const response = await fetch(`/api/memories/${encodeURIComponent(memoryId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: content.trim() }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'تعذر تصحيح الذاكرة');
      const memoryResponse = await fetch(`/api/memories?agentId=${encodeURIComponent(agentId)}&limit=50`, { cache: 'no-store' });
      if (memoryResponse.ok) {
        const memoryData = await memoryResponse.json();
        setMemories(memoryData.memories ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تصحيح الذاكرة');
    }
  };

  const handleArchiveMemory = async (memoryId: string) => {
    if (!window.confirm('أرشفة هذه الذاكرة؟ ستُستبعد من الاسترجاع مع الاحتفاظ بسجلها.')) return;
    setError(null);
    try {
      const response = await fetch(`/api/memories/${encodeURIComponent(memoryId)}`, { method: 'DELETE' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'تعذر أرشفة الذاكرة');
      setMemories((current) => current.filter((memory) => memory.id !== memoryId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر أرشفة الذاكرة');
    }
  };

  const handleMoveZone = async (zone: string) => {
    if (!agent) return;
    const statusMap: Record<string, string> = {
      desk: 'working',
      boardroom: 'discussing',
      cafeteria: 'chilling',
      lazy_room: 'chilling',
    };

    try {
      await fetch('/api/zones', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agentId, zone, status: statusMap[zone] ?? 'idle' }),
      });
      await loadAgentData();
    } catch (err) {
      console.error('Failed to move agent:', err);
    }
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, 'primary' | 'success' | 'warning' | 'error' | 'info' | 'default'> = {
      working: 'success',
      discussing: 'primary',
      chilling: 'info',
      idle: 'default',
      offline: 'default',
    };
    const labels: Record<string, string> = {
      working: 'يعمل',
      discussing: 'في اجتماع',
      chilling: 'استراحة',
      idle: 'انتظار',
      offline: 'غير متصل',
    };
    return (
      <Badge variant={variants[status] ?? 'default'} dot={true} dotColor="currentColor">
        {labels[status] ?? status}
      </Badge>
    );
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl p-4 space-y-4" dir="rtl">
        <div className="flex items-center gap-4">
          <Link href="/" className="btn btn-ghost btn-sm">← العودة</Link>
          <div className="flex-1" />
        </div>
        <div className="card animate-pulse-slow space-y-4 p-8 text-center">
          <div className="h-20 w-20 mx-auto rounded-full bg-bg-tertiary" />
          <div className="h-6 w-48 mx-auto bg-bg-tertiary rounded" />
          <div className="h-4 w-64 mx-auto bg-bg-tertiary rounded mt-2" />
        </div>
      </div>
    );
  }

  if (error || !agent) {
    return (
      <div className="mx-auto max-w-4xl p-4 space-y-4" dir="rtl">
        <div className="flex items-center gap-4">
          <Link href="/" className="btn btn-ghost btn-sm">← العودة</Link>
          <div className="flex-1" />
        </div>
        <div className="card border-error p-8 text-center">
          <h2 className="text-xl font-bold text-error mb-2">تعذر تحميل الموظف</h2>
          <p className="text-fg-secondary mb-4">{error ?? 'الموظف غير موجود'}</p>
          <Link href="/" className="btn btn-primary">العودة للرئيسية</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto p-4 md:p-6 space-y-6" dir="rtl">
      {/* Agent Identity Section */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border-primary pb-6">
        <div className="flex items-center gap-4">
          <Avatar
            size="xl"
            fallback={agent.name.charAt(0)}
            alt={agent.name}
            className="ring-2 ring-brand-primary"
          />
          <div>
            <h1 className="text-xl font-bold text-fg-primary">{agent.name}</h1>
            <p className="text-sm text-fg-secondary">{agent.roleTitle}</p>
            <div className="flex items-center gap-2 mt-1">
              <Badge variant="office" size="sm">{agent.roleCode}</Badge>
              {getStatusBadge(agent.status)}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link href={`/chat?agent=${agent.id}`}>
            <Button variant="primary" size="sm">
              💬 مراسلة
            </Button>
          </Link>
          <select
            value={agent.zone}
            onChange={(e) => handleMoveZone(e.target.value)}
            className="input input-sm w-auto"
          >
            <option value="desk">🏠 المكتب</option>
            <option value="boardroom">🤝 قاعة الاجتماعات</option>
            <option value="cafeteria">☕ الكافيتريا</option>
            <option value="lazy_room">🛋️ اللايزي روم</option>
          </select>
          <Button variant="secondary" size="sm" onClick={loadAgentData}>
            ↻ تحديث
          </Button>
        </div>
      </div>

      {/* Tabs - Profile, Activity, and Office Windows */}
      <Tabs defaultValue="profile" onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="profile">👤 الملف الشخصي</TabsTrigger>
          <TabsTrigger value="activity">📋 النشاط</TabsTrigger>
          <TabsTrigger value="memory">🧠 الذاكرة</TabsTrigger>
          <TabsTrigger value="windows">🪟 نوافذ المكتب</TabsTrigger>
        </TabsList>

        <TabsContent value="profile" className="mt-4">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {/* دور الوظيفة */}
            <Card variant="outlined" className="overflow-hidden">
              <CardHeader className="bg-brand-primary/10 border-b border-brand-primary/20">
                <CardTitle className="text-base flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-brand-primary" />
                  معلومات الدور
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 p-4">
                <div>
                  <label className="text-ui-label text-fg-secondary block mb-1">المسمى الوظيفي</label>
                  <p className="text-fg-primary font-medium">{agent.roleTitle}</p>
                </div>
                <div>
                  <label className="text-ui-label text-fg-secondary block mb-1">كود الدور</label>
                  <p className="text-fg-primary font-mono text-sm">{agent.roleCode}</p>
                </div>
                <div>
                  <label className="text-ui-label text-fg-secondary block mb-1">الموديل الأساسي</label>
                  <p className="text-fg-primary font-mono text-sm">{agent.modelId}</p>
                </div>
                <div>
                  <label className="text-ui-label text-fg-secondary block mb-1">موديل الاحتياط</label>
                  <p className="text-fg-primary font-mono text-sm">{agent.fallbackModelId}</p>
                </div>
                <div>
                  <label className="text-ui-label text-fg-secondary block mb-1">صلاحية تعديل التطبيقات</label>
                  <Badge variant={agent.canMutateApps ? 'success' : 'default'} dot className="mt-1">
                    {agent.canMutateApps ? 'مفعلة' : 'معطلة'}
                  </Badge>
                </div>
                <div>
                  <label className="text-ui-label text-fg-secondary block mb-1">تاريخ الإنشاء</label>
                  <p className="text-fg-primary text-sm mt-1">
                    {formatEventDateTime(agent.createdAt)}
                  </p>
                </div>
                <div className="pt-2 border-t border-border-primary">
                  <label className="text-ui-label text-fg-secondary block mb-1">آخر تحديث</label>
                  <p className="text-fg-primary text-sm mt-1">
                    {formatEventDateTime(agent.updatedAt)}
                  </p>
                </div>
              </CardContent>
            </Card>

            {/* الشخصية والتوجيه */}
            <Card variant="outlined" className="overflow-hidden md:col-span-2 lg:col-span-2">
              <CardHeader className="bg-brand-primary/10 border-b border-brand-primary/20">
                <CardTitle className="text-base flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-brand-primary" />
                  الشخصية والتوجيه
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 p-4">
                <div>
                  <label className="text-ui-label text-fg-secondary block mb-1">برومبت الشخصية (Persona)</label>
                  <Textarea
                    value={agent.personaPrompt}
                    readOnly
                    rows={6}
                    className="mt-1 bg-bg-primary text-fg-secondary border-border-primary"
                  />
                </div>
                <div>
                  <label className="text-ui-label text-fg-secondary block mb-1">العدسة النقدية (Critical Lens)</label>
                  <Textarea
                    value={agent.criticalLens}
                    readOnly
                    rows={4}
                    className="mt-1 bg-bg-primary text-fg-secondary border-border-primary"
                  />
                </div>
              </CardContent>
            </Card>

            {/* الإحصائيات السريعة */}
            <Card variant="outlined" className="overflow-hidden">
              <CardHeader className="bg-status-success-bg border-b border-status-success-border">
                <CardTitle className="text-base flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-status-success-border" />
                  الحالة الحالية
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 p-4">
                <div className="flex items-center justify-between py-2 border-b border-border-primary">
                  <span className="text-fg-secondary">الطاقة</span>
                  <div className="flex items-center gap-2">
                    <div className="w-24 h-2 bg-bg-tertiary rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-status-success-border transition-all duration-300" 
                        style={{ width: `${agent.energy}%` }}
                      />
                    </div>
                    <span className="text-fg-primary font-mono text-sm w-10 text-right">{agent.energy}%</span>
                  </div>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-border-primary">
                  <span className="text-fg-secondary">المعنويات</span>
                  <div className="flex items-center gap-2">
                    <div className="w-24 h-2 bg-bg-tertiary rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-status-warning-border transition-all duration-300" 
                        style={{ width: `${agent.morale}%` }}
                      />
                    </div>
                    <span className="text-fg-primary font-mono text-sm w-10 text-right">{agent.morale}%</span>
                  </div>
                </div>
                <div className="flex items-center justify-between py-2">
                  <span className="text-fg-secondary">المنطقة</span>
                  <Badge variant="info" className="text-xs">{getZoneLabel(agent.zone)}</Badge>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="activity" className="mt-4">
          <Card variant="outlined">
            <CardHeader className="bg-brand-primary/10 border-b border-brand-primary/20">
              <CardTitle className="text-base flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-brand-primary" />
                  سجل النشاط
                </span>
                <Badge variant="office" size="sm">{activities.length}</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {activities.length === 0 ? (
                <div className="p-8 text-center text-fg-tertiary">
                  <svg className="w-12 h-12 mx-auto text-fg-muted mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                  </svg>
                  <p>لا توجد أحداث نشاط بعد</p>
                  <p className="text-sm mt-1">سيظهر النشاط هنا عند بدء الموظف بالعمل</p>
                </div>
              ) : (
                <ActivityTimeline activities={activities} />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="memory" className="mt-4 space-y-4">
          <Card variant="outlined">
            <CardHeader>
              <CardTitle className="text-base">إضافة ذاكرة للموظف</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateMemory} className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <label className="space-y-1 text-xs text-fg-secondary">
                  نوع الذاكرة
                  <Input value={memoryKind} onChange={(event) => setMemoryKind(event.target.value)} maxLength={64} />
                </label>
                <label className="space-y-1 text-xs text-fg-secondary">
                  الأهمية (1–10)
                  <select className="input w-full" value={memoryImportance} onChange={(event) => setMemoryImportance(event.target.value)}>
                    {Array.from({ length: 10 }, (_, index) => index + 1).map((value) => <option key={value} value={value}>{value}</option>)}
                  </select>
                </label>
                {canManageSharedMemory && (
                  <label className="space-y-1 text-xs text-fg-secondary">
                    نطاق الذاكرة
                    <select className="input w-full" value={memoryScope} onChange={(event) => setMemoryScope(event.target.value)}>
                      <option value="agent_private">خاصة بهذا الموظف</option>
                      <option value="team_shared">مشتركة مع الفريق</option>
                    </select>
                  </label>
                )}
                <label className="space-y-1 text-xs text-fg-secondary md:col-span-2">
                  المحتوى
                  <Textarea value={memoryContent} onChange={(event) => setMemoryContent(event.target.value)} rows={3} maxLength={10000} placeholder="معلومة ثابتة أو تفضيل أو قرار أو درس مستفاد..." />
                </label>
                <div className="flex items-center justify-between gap-3 md:col-span-2">
                  <p className="text-[11px] text-fg-tertiary">تصحيح ذاكرة موجودة ينشئ نسخة جديدة ويحفظ النسخة السابقة كسجل تاريخي.</p>
                  <Button type="submit" loading={memorySaving} disabled={!memoryContent.trim() || memorySaving}>حفظ الذاكرة</Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card variant="outlined">
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-base">
                <span>الذكريات المتاحة للاسترجاع</span>
                <Badge variant="office">{memories.length}</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {memories.length === 0 ? (
                <div className="py-8 text-center text-sm text-fg-tertiary">لا توجد ذكريات نشطة لهذا الموظف أو للفريق.</div>
              ) : memories.map((memory) => {
                const canEdit = memory.scope === 'agent_private' || canManageSharedMemory;
                let tags: string[] = [];
                try { const parsed = JSON.parse(memory.tags || '[]'); if (Array.isArray(parsed)) tags = parsed; } catch {}
                return (
                  <div key={memory.id} className="space-y-2 rounded-xl border border-border-primary bg-bg-tertiary/30 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={memory.scope === 'team_shared' ? 'primary' : 'default'}>{memory.scope === 'team_shared' ? 'مشتركة' : 'خاصة'}</Badge>
                        <Badge variant="default">أهمية {memory.importance}/10</Badge>
                        <span className="text-[11px] text-fg-tertiary">{memory.kind} · {memory.source}</span>
                      </div>
                      <span className="text-[10px] text-fg-tertiary">{formatEventDateTime(memory.createdAt)}</span>
                    </div>
                    {canEdit ? (
                      <form onSubmit={(event) => {
                        event.preventDefault();
                        const form = new FormData(event.currentTarget);
                        void handleCorrectMemory(memory.id, String(form.get('content') ?? ''));
                      }} className="space-y-2">
                        <Textarea name="content" defaultValue={memory.content} rows={3} maxLength={10000} />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap gap-1">
                            {tags.map((tag) => <Badge key={tag} variant="default">{tag}</Badge>)}
                          </div>
                          <div className="flex gap-2">
                            <Button type="submit" size="xs" variant="secondary">تصحيح / حفظ نسخة</Button>
                            <Button type="button" size="xs" variant="ghost" onClick={() => void handleArchiveMemory(memory.id)}>أرشفة</Button>
                          </div>
                        </div>
                      </form>
                    ) : (
                      <p className="whitespace-pre-wrap text-sm text-fg-secondary">{memory.content}</p>
                    )}
                    {memory.sourceRef && <p className="break-all text-[10px] text-fg-tertiary">المصدر: {memory.sourceRef}</p>}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="windows" className="mt-4">
          {agent && <AgentOfficeWindows agent={agent} />}
        </TabsContent>
      </Tabs>
    </div>
  );
}