'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Button, Card, CardContent, CardHeader, CardTitle, Badge } from '@/components/ui/DesignSystem';
import { getAllowedTaskTransitions } from '@/lib/tasks/workflow';

type TaskStatus = 'INBOX' | 'ASSIGNED' | 'IN_PROGRESS' | 'BLOCKED' | 'REVIEW' | 'DONE' | 'ARCHIVED' | 'CANCELLED';
type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';

interface Task {
  id: string;
  title: string;
  description: string | null;
  project: string | null;
  assigneeId: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  dueAt: string | null;
  createdBy: string;
  evidence: string | null;
  nextAction: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

interface TaskHistoryEvent {
  id: string;
  eventType: string;
  summary: string;
  payloadJson: string;
  createdAt: string;
}

interface Agent {
  id: string;
  name: string;
  roleTitle: string;
  color: string;
}

const STATUS_LABELS: Record<TaskStatus, string> = {
  INBOX: 'الوارد',
  ASSIGNED: 'مُسندة',
  IN_PROGRESS: 'قيد التنفيذ',
  BLOCKED: 'متوقفة',
  REVIEW: 'مراجعة',
  DONE: 'مكتملة',
  ARCHIVED: 'مؤرشفة',
  CANCELLED: 'ملغاة',
};

const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'منخفضة',
  medium: 'متوسطة',
  high: 'عالية',
  urgent: 'عاجلة',
};

const ACTIVE_STATUSES: TaskStatus[] = ['INBOX', 'ASSIGNED', 'IN_PROGRESS', 'BLOCKED', 'REVIEW'];
const ALL_STATUSES: TaskStatus[] = [...ACTIVE_STATUSES, 'DONE', 'ARCHIVED', 'CANCELLED'];
export default function TasksPage() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [historyByTask, setHistoryByTask] = useState<Record<string, TaskHistoryEvent[]>>({});
  const [historyOpen, setHistoryOpen] = useState<Record<string, boolean>>({});
  const [historyLoading, setHistoryLoading] = useState<Record<string, boolean>>({});
  const [agents, setAgents] = useState<Agent[]>([]);
  const [canManageTasks, setCanManageTasks] = useState(false);
  const [canCreateTasks, setCanCreateTasks] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ACTIVE' | TaskStatus | 'ALL'>('ACTIVE');
  const [search, setSearch] = useState('');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [project, setProject] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [dueAt, setDueAt] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [taskResponse, agentResponse] = await Promise.all([
        fetch('/api/tasks?limit=500', { cache: 'no-store' }),
        fetch('/api/agents', { cache: 'no-store' }),
      ]);
      const taskData = await taskResponse.json().catch(() => ({}));
      if (!taskResponse.ok || taskData.ok === false) {
        throw new Error(taskData.error || 'تعذر تحميل المهام');
      }
      setTasks(taskData.tasks ?? []);
      setCanManageTasks(Boolean(taskData.canManageTasks));
      setCanCreateTasks(Boolean(taskData.canCreateTasks));

      if (agentResponse.ok) {
        const agentData = await agentResponse.json().catch(() => ({}));
        setAgents(agentData.agents ?? []);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل البيانات');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const visibleTasks = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return tasks.filter((task) => {
      const matchesStatus = statusFilter === 'ALL'
        ? true
        : statusFilter === 'ACTIVE'
          ? ACTIVE_STATUSES.includes(task.status)
          : task.status === statusFilter;
      const matchesSearch = !query ||
        task.title.toLocaleLowerCase().includes(query) ||
        (task.description ?? '').toLocaleLowerCase().includes(query) ||
        (task.project ?? '').toLocaleLowerCase().includes(query);
      return matchesStatus && matchesSearch;
    });
  }, [tasks, statusFilter, search]);

  const agentName = (id: string | null) => agents.find((agent) => agent.id === id)?.name ?? (id ? 'موظف غير معروف' : 'غير مُسندة');

  const createTask = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    try {
      const response = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || null,
          project: project.trim() || null,
          assigneeId: assigneeId || null,
          priority,
          dueAt: dueAt || null,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(data.error || 'تعذر إنشاء المهمة');
      setTitle('');
      setDescription('');
      setProject('');
      setAssigneeId('');
      setPriority('medium');
      setDueAt('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء المهمة');
    } finally {
      setSaving(false);
    }
  };

  const patchTask = async (id: string, patch: Record<string, unknown>) => {
    try {
      const response = await fetch(`/api/tasks/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(data.error || 'تعذر تحديث المهمة');
      setTasks((current) => current.map((task) => task.id === id ? data.task : task));
      setHistoryByTask((current) => { const next = { ...current }; delete next[id]; return next; });
      setError(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذر تحديث المهمة';
      await load();
      setError(message);
    }
  };

  const archiveTask = async (id: string) => {
    try {
      const response = await fetch(`/api/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(data.error || 'تعذر أرشفة المهمة');
      setTasks((current) => current.map((task) => task.id === id ? data.task : task));
      setHistoryByTask((current) => { const next = { ...current }; delete next[id]; return next; });
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر أرشفة المهمة');
    }
  };
  const toggleHistory = async (id: string) => {
    const willOpen = !historyOpen[id];
    setHistoryOpen((current) => ({ ...current, [id]: willOpen }));
    if (!willOpen || historyByTask[id] || historyLoading[id]) return;

    setHistoryLoading((current) => ({ ...current, [id]: true }));
    try {
      const response = await fetch(`/api/tasks/${encodeURIComponent(id)}`, { cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(data.error || 'تعذر تحميل سجل المهمة');
      setHistoryByTask((current) => ({ ...current, [id]: data.history ?? [] }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل سجل المهمة');
      setHistoryOpen((current) => ({ ...current, [id]: false }));
    } finally {
      setHistoryLoading((current) => ({ ...current, [id]: false }));
    }
  };

  const getHistoryReason = (event: TaskHistoryEvent): string | null => {
    try {
      const payload = JSON.parse(event.payloadJson || '{}');
      return typeof payload.reason === 'string' && payload.reason.trim() ? payload.reason : null;
    } catch {
      return null;
    }
  };


  return (
    <main className="mx-auto w-full max-w-7xl space-y-5 p-4 md:p-6" dir="rtl">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-fg-primary">إدارة المهام</h1>
          <p className="mt-1 text-sm text-fg-secondary">إنشاء المهام وإسنادها ومتابعة دورة تنفيذها</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="primary">{tasks.filter((task) => ACTIVE_STATUSES.includes(task.status)).length} مهام نشطة</Badge>
          <Button variant="secondary" size="sm" onClick={() => void load()} disabled={loading}>تحديث</Button>
        </div>
      </header>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {canCreateTasks && (
        <Card variant="outlined">
          <CardHeader>
            <CardTitle>إنشاء مهمة جديدة</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={createTask} className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              <label className="space-y-1 text-xs text-fg-secondary md:col-span-2 xl:col-span-3">
                عنوان المهمة *
                <input value={title} onChange={(event) => setTitle(event.target.value)} required maxLength={180} className="input w-full" placeholder="اكتب عنوانًا واضحًا قابلًا للتنفيذ" />
              </label>
              <label className="space-y-1 text-xs text-fg-secondary md:col-span-2">
                الوصف
                <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={3} className="input w-full" placeholder="المطلوب والسياق والمخرجات المتوقعة" />
              </label>
              <label className="space-y-1 text-xs text-fg-secondary">
                المشروع / المجال
                <input value={project} onChange={(event) => setProject(event.target.value)} className="input w-full" placeholder="اختياري" />
              </label>
              {canManageTasks && <label className="space-y-1 text-xs text-fg-secondary">
                الموظف المسؤول
                <select value={assigneeId} onChange={(event) => setAssigneeId(event.target.value)} className="input w-full">
                  <option value="">بدون إسناد</option>
                  {canManageTasks && agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name} — {agent.roleTitle}</option>)}
                </select>
              </label>}
              <label className="space-y-1 text-xs text-fg-secondary">
                الأولوية
                <select value={priority} onChange={(event) => setPriority(event.target.value as TaskPriority)} className="input w-full">
                  {Object.entries(PRIORITY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-xs text-fg-secondary">
                تاريخ الاستحقاق
                <input type="date" value={dueAt} onChange={(event) => setDueAt(event.target.value)} className="input w-full" />
              </label>
              <div className="flex items-end">
                <Button type="submit" loading={saving} disabled={!title.trim() || saving} className="w-full">إنشاء المهمة</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <section className="flex flex-wrap items-center gap-2">
        <input value={search} onChange={(event) => setSearch(event.target.value)} className="input min-w-[220px] flex-1" placeholder="بحث في عنوان المهمة أو وصفها أو المشروع..." />
        <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)} className="input w-auto min-w-[150px]">
          <option value="ACTIVE">المهام النشطة</option>
          <option value="ALL">كل الحالات</option>
          {ALL_STATUSES.map((status) => <option key={status} value={status}>{STATUS_LABELS[status]}</option>)}
        </select>
      </section>

      {loading ? (
        <div className="rounded-xl border border-border-primary bg-bg-secondary p-12 text-center text-sm text-fg-tertiary">جارٍ تحميل المهام...</div>
      ) : visibleTasks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border-primary bg-bg-secondary/50 p-12 text-center">
          <p className="font-semibold text-fg-primary">لا توجد مهام في هذا العرض</p>
          <p className="mt-1 text-xs text-fg-tertiary">أنشئ مهمة جديدة أو غيّر مرشح الحالة</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {visibleTasks.map((task) => (
            <Card key={task.id} variant="outlined" className="min-w-0">
              <CardContent className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="break-words font-bold text-fg-primary">{task.title}</h2>
                    {task.project && <p className="mt-1 text-[11px] text-fg-tertiary">{task.project}</p>}
                  </div>
                  <Badge variant={task.priority === 'urgent' ? 'error' : task.priority === 'high' ? 'warning' : 'default'}>{PRIORITY_LABELS[task.priority]}</Badge>
                </div>
                {task.description && <p className="whitespace-pre-wrap text-sm text-fg-secondary">{task.description}</p>}
                <div className="grid grid-cols-1 gap-2 text-xs text-fg-tertiary sm:grid-cols-2">
                  <span>المسؤول: <strong className="text-fg-secondary">{agentName(task.assigneeId)}</strong></span>
                  <span>الاستحقاق: <strong className="text-fg-secondary">{task.dueAt ? new Date(task.dueAt).toLocaleDateString('ar-EG') : 'غير محدد'}</strong></span>
                </div>
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    const form = new FormData(event.currentTarget);
                    void patchTask(task.id, {
                      evidence: String(form.get('evidence') ?? '').trim() || null,
                      nextAction: String(form.get('nextAction') ?? '').trim() || null,
                      reason: String(form.get('reason') ?? '').trim() || null,
                    });
                  }}
                  className="grid grid-cols-1 gap-2 rounded-lg bg-bg-tertiary p-3 sm:grid-cols-2"
                >
                  <label className="space-y-1 text-[11px] text-fg-tertiary">
                    الدليل / المخرج
                    <input name="evidence" defaultValue={task.evidence ?? ''} className="input w-full" placeholder="رابط أو وصف النتيجة" />
                  </label>
                  <label className="space-y-1 text-[11px] text-fg-tertiary">
                    الخطوة التالية
                    <input name="nextAction" defaultValue={task.nextAction ?? ''} className="input w-full" placeholder="ما الإجراء القادم؟" />
                  </label>
                  <label className="space-y-1 text-[11px] text-fg-tertiary sm:col-span-2">
                    سبب التحديث (اختياري)
                    <input name="reason" maxLength={1000} className="input w-full" placeholder="سبب التغيير أو العائق أو قرار المراجعة" />
                  </label>
                  <div className="sm:col-span-2">
                    <Button type="submit" size="xs" variant="secondary">حفظ التقدم</Button>
                  </div>
                </form>
                <div className="flex flex-wrap items-center gap-2 border-t border-border-primary pt-3">
                  <label className="flex min-w-[150px] flex-1 items-center gap-2 text-[11px] text-fg-tertiary">
                    الحالة
                    <select value={task.status} onChange={(event) => void patchTask(task.id, { status: event.target.value })} className="input min-w-0 flex-1">
                      {[task.status, ...getAllowedTaskTransitions(task.status)].map((status) => <option key={status} value={status}>{STATUS_LABELS[status]}</option>)}
                    </select>
                  </label>
                  {canCreateTasks && (
                    <Button size="xs" variant="ghost" onClick={() => void archiveTask(task.id)}>أرشفة</Button>
                  )}
                  {canManageTasks && (
                    <>
                      <label className="flex min-w-[160px] flex-1 items-center gap-2 text-[11px] text-fg-tertiary">
                        الإسناد
                        <select value={task.assigneeId ?? ''} onChange={(event) => void patchTask(task.id, { assigneeId: event.target.value || null })} className="input min-w-0 flex-1">
                          <option value="">بدون إسناد</option>
                          {agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
                        </select>
                      </label>
                    </>
                  )}
                  <Button size="xs" variant="secondary" onClick={() => void toggleHistory(task.id)}>
                    {historyOpen[task.id] ? 'إخفاء السجل' : 'سجل النشاط'}
                  </Button>
                </div>
                {historyOpen[task.id] && (
                  <section className="space-y-2 rounded-lg border border-border-primary bg-bg-tertiary p-3" aria-label={`سجل نشاط المهمة ${task.title}`}>
                    <h3 className="text-xs font-bold text-fg-secondary">سجل النشاط</h3>
                    {historyLoading[task.id] ? (
                      <p className="text-xs text-fg-tertiary">جارٍ تحميل السجل...</p>
                    ) : (historyByTask[task.id] ?? []).length === 0 ? (
                      <p className="text-xs text-fg-tertiary">لا توجد أحداث مسجلة لهذه المهمة حتى الآن</p>
                    ) : (
                      <ol className="space-y-2">
                        {(historyByTask[task.id] ?? []).map((event) => (
                          <li key={event.id} className="border-r-2 border-brand-primary/40 pr-3">
                            <p className="text-xs text-fg-primary">{event.summary}</p>
                            {getHistoryReason(event) && <p className="mt-1 text-[11px] text-fg-secondary">السبب: {getHistoryReason(event)}</p>}
                            <time className="mt-1 block text-[10px] text-fg-tertiary" dateTime={event.createdAt}>
                              {new Date(event.createdAt).toLocaleString('ar-EG')}
                            </time>
                          </li>
                        ))}
                      </ol>
                    )}
                  </section>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </main>
  );
}
