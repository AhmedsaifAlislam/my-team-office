'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Button, Badge, Card, CardHeader, CardTitle, CardContent, Avatar, Input, Textarea, Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/DesignSystem';
import type { OfficeAgentItem } from '@/components/office/OfficeMap';
import { formatEventDateTime } from '@/lib/utils';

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

export default function AgentWorkspacePage() {
  const params = useParams();
  const router = useRouter();
  const agentId = params.id as string;

  const [agent, setAgent] = useState<AgentDetail | null>(null);
  const [activities, setActivities] = useState<ActivityEvent[]>([]);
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
      const [agentRes, activitiesRes] = await Promise.all([
        fetch(`/api/agents`, { cache: 'no-store' }),
        fetch(`/api/agents/activities?agentId=${agentId}&limit=50`, { cache: 'no-store' }),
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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'فشل تحميل البيانات');
    } finally {
      setLoading(false);
    }
  };

  // تحديث صامت للحالة/النشاط
  const refreshLiveData = async () => {
    try {
      const [agentRes, activitiesRes] = await Promise.all([
        fetch(`/api/agents`, { cache: 'no-store' }),
        fetch(`/api/agents/activities?agentId=${agentId}&limit=50`, { cache: 'no-store' }),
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
    } catch {
      // التحديث الدوري الصامت لا يجب أن يعطّل الصفحة.
    }
  };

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

  // Update ContextBar with agent stats
  useEffect(() => {
    if (agent) {
      const energyEl = document.getElementById('context-energy');
      const moraleEl = document.getElementById('context-morale');
      const modelEl = document.getElementById('context-model');
      
      if (energyEl) energyEl.textContent = `${agent.energy}%`;
      if (moraleEl) moraleEl.textContent = `${agent.morale}%`;
      if (modelEl) modelEl.textContent = agent.modelId;
    }
  }, [agent]);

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

  const getZoneLabel = (zone: string) => {
    const labels: Record<string, string> = {
      desk: '🏠 المكتب',
      boardroom: '🤝 قاعة الاجتماعات',
      cafeteria: '☕ الكافيتريا',
      lazy_room: '🛋️ اللايزي روم',
    };
    return labels[zone] ?? zone;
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
          <div className="h-20 w-20 mx-auto rounded-full bg-slate-800" />
          <div className="h-6 w-48 mx-auto bg-slate-800 rounded" />
          <div className="h-4 w-64 mx-auto bg-slate-800 rounded mt-2" />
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

      {/* Tabs - Chat removed, only Profile and Activity */}
      <Tabs defaultValue="profile" onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="profile">👤 الملف الشخصي</TabsTrigger>
          <TabsTrigger value="activity">📋 النشاط</TabsTrigger>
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
              <CardHeader className="bg-emerald-500/10 border-b border-emerald-500/20">
                <CardTitle className="text-base flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  الحالة الحالية
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 p-4">
                <div className="flex items-center justify-between py-2 border-b border-border-primary">
                  <span className="text-fg-secondary">الطاقة</span>
                  <div className="flex items-center gap-2">
                    <div className="w-24 h-2 bg-ink-800 rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-emerald-500 transition-all duration-300" 
                        style={{ width: `${agent.energy}%` }}
                      />
                    </div>
                    <span className="text-fg-primary font-mono text-sm w-10 text-right">{agent.energy}%</span>
                  </div>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-border-primary">
                  <span className="text-fg-secondary">المعنويات</span>
                  <div className="flex items-center gap-2">
                    <div className="w-24 h-2 bg-ink-800 rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-amber-500 transition-all duration-300" 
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
                  <svg className="w-12 h-12 mx-auto text-ink-600 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                  </svg>
                  <p>لا توجد أحداث نشاط بعد</p>
                  <p className="text-sm mt-1">سيظهر النشاط هنا عند بدء الموظف بالعمل</p>
                </div>
              ) : (
                <div className="divide-y divide-border-primary max-h-[600px] overflow-y-auto">
                  {activities.map((event) => (
                    <div key={event.id} className="p-4 hover:bg-bg-tertiary/50 transition-colors">
                      <div className="flex items-start gap-3">
                        <Badge
                          variant="info"
                          size="sm"
                          className="flex-shrink-0 mt-0.5"
                        >
                          {event.eventType}
                        </Badge>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-fg-primary">{event.summary}</p>
                          <p className="text-[11px] text-fg-tertiary mt-1 flex items-center gap-2">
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
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}