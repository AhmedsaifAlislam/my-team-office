'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@/components/ui/DesignSystem';

type MemoryScope = 'agent_private' | 'team_shared' | 'project';
type MemoryKind = 'fact' | 'preference' | 'decision' | 'lesson' | 'sop' | 'case' | 'correction' | 'context';

interface Memory {
  id: string;
  agentId: string;
  kind: MemoryKind;
  content: string;
  importance: number;
  scope: MemoryScope;
  projectId: string | null;
  source: string;
  sourceId: string | null;
  tags: string[];
  provenance: Record<string, unknown>;
  status: string;
  retentionUntil: string | null;
  createdAt: string;
  updatedAt: string;
  accessCount: number;
  score?: number;
}

interface Agent {
  id: string;
  name: string;
  roleTitle: string;
}

const SCOPE_LABELS: Record<MemoryScope, string> = {
  agent_private: 'ذاكرة خاصة بالموظف',
  team_shared: 'معرفة مشتركة للفريق',
  project: 'ذاكرة مشروع',
};

const KIND_LABELS: Record<MemoryKind, string> = {
  fact: 'معلومة',
  preference: 'تفضيل',
  decision: 'قرار',
  lesson: 'درس مستفاد',
  sop: 'إجراء تشغيلي',
  case: 'حالة',
  correction: 'تصحيح',
  context: 'سياق',
};

export default function MemoryPage() {
  const [memories, setMemories] = useState<Memory[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [isOwner, setIsOwner] = useState(false);
  const [canManageShared, setCanManageShared] = useState(false);
  const [projectIds, setProjectIds] = useState<string[]>([]);
  const [actorAgentId, setActorAgentId] = useState('ops');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState('');
  const [editingTags, setEditingTags] = useState('');
  const [editingImportance, setEditingImportance] = useState(5);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [retrievalContext, setRetrievalContext] = useState('');
  const [scopeFilter, setScopeFilter] = useState<'all' | MemoryScope>('all');

  const [content, setContent] = useState('');
  const [scope, setScope] = useState<MemoryScope>('agent_private');
  const [kind, setKind] = useState<MemoryKind>('fact');
  const [importance, setImportance] = useState(5);
  const [agentId, setAgentId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [tags, setTags] = useState('');
  const [retentionUntil, setRetentionUntil] = useState('');

  const load = useCallback(async (searchQuery = '') => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit: '200' });
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (scopeFilter !== 'all') params.set('scope', scopeFilter);
      const [memoryResponse, agentResponse] = await Promise.all([
        fetch(`/api/memories?${params.toString()}`, { cache: 'no-store' }),
        fetch('/api/agents', { cache: 'no-store' }),
      ]);
      const memoryData = await memoryResponse.json().catch(() => ({}));
      if (!memoryResponse.ok || memoryData.ok === false) throw new Error(memoryData.error || 'تعذر تحميل الذاكرة');
      setMemories(memoryData.memories ?? []);
      setRetrievalContext(memoryData.context ?? '');
      setIsOwner(Boolean(memoryData.isOwner));
      setCanManageShared(Boolean(memoryData.canManageShared));
      setProjectIds(memoryData.projectIds ?? []);
      setActorAgentId(memoryData.agentId ?? 'ops');
      if (agentResponse.ok) {
        const agentData = await agentResponse.json().catch(() => ({}));
        setAgents(agentData.agents ?? []);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل الذاكرة');
    } finally {
      setLoading(false);
    }
  }, [scopeFilter]);

  useEffect(() => { void load(); }, [load]);

  const search = async (event: FormEvent) => {
    event.preventDefault();
    await load(query);
  };

  const createMemory = async (event: FormEvent) => {
    event.preventDefault();
    if (!content.trim() || saving) return;
    setSaving(true);
    try {
      const response = await fetch('/api/memories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: content.trim(),
          scope,
          kind,
          importance,
          agentId: agentId || undefined,
          projectId: projectId || undefined,
          tags: tags.split(',').map((tag) => tag.trim()).filter(Boolean),
          retentionUntil: retentionUntil || null,
          source: 'manual',
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(data.error || 'تعذر حفظ الذاكرة');
      setContent('');
      setTags('');
      setProjectId('');
      setRetentionUntil('');
      await load(query);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ الذاكرة');
    } finally {
      setSaving(false);
    }
  };

  const archiveMemory = async (id: string) => {
    try {
      const response = await fetch(`/api/memories/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(data.error || 'تعذر أرشفة الذاكرة');
      setMemories((current) => current.filter((memory) => memory.id !== id));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر أرشفة الذاكرة');
    }
  };
  const canEditMemory = (memory: Memory) => isOwner ||
    (memory.scope === 'agent_private' && memory.agentId === actorAgentId) ||
    (memory.scope === 'team_shared' && canManageShared) ||
    (memory.scope === 'project' && Boolean(memory.projectId && (canManageShared || projectIds.includes(memory.projectId))));

  const beginEdit = (memory: Memory) => {
    setEditingId(memory.id);
    setEditingContent(memory.content);
    setEditingTags(memory.tags.join(', '));
    setEditingImportance(memory.importance);
  };

  const saveEdit = async (id: string) => {
    try {
      const response = await fetch(`/api/memories/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: editingContent,
          tags: editingTags.split(',').map((tag) => tag.trim()).filter(Boolean),
          importance: editingImportance,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(data.error || 'تعذر تحديث الذاكرة');
      setEditingId(null);
      await load(query);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث الذاكرة');
    }
  };


  return (
    <main dir="rtl" className="mx-auto w-full max-w-7xl space-y-5 p-4 md:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-fg-primary">ذاكرة الفريق والمعرفة</h1>
          <p className="mt-1 text-sm text-fg-secondary">معلومات خاصة بكل موظف ومعرفة مشتركة وسياق المشاريع مع مصدر واضح لكل سجل</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void load(query)} disabled={loading}>تحديث</Button>
      </header>

      {error && <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</div>}

      <Card variant="outlined">
        <CardHeader><CardTitle>إضافة ذاكرة أو معرفة</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={createMemory} className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            <label className="space-y-1 text-xs text-fg-secondary">
              النطاق
              <select value={scope} onChange={(event) => setScope(event.target.value as MemoryScope)} className="input w-full">
                <option value="agent_private">ذاكرة خاصة بالموظف</option>
                {canManageShared && <option value="team_shared">معرفة مشتركة للفريق</option>}
                {(canManageShared || projectIds.length > 0) && <option value="project">ذاكرة مشروع</option>}
              </select>
            </label>
            <label className="space-y-1 text-xs text-fg-secondary">
              النوع
              <select value={kind} onChange={(event) => setKind(event.target.value as MemoryKind)} className="input w-full">
                {Object.entries(KIND_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs text-fg-secondary">
              الأهمية: {importance}/10
              <input type="range" min={1} max={10} value={importance} onChange={(event) => setImportance(Number(event.target.value))} className="w-full" />
            </label>
            {isOwner && scope === 'agent_private' && (
              <label className="space-y-1 text-xs text-fg-secondary">
                الموظف المالك
                <select value={agentId} onChange={(event) => setAgentId(event.target.value)} className="input w-full">
                  <option value="">الموظف الافتراضي</option>
                  {agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name} — {agent.roleTitle}</option>)}
                </select>
              </label>
            )}
            {scope === 'project' && (
              <label className="space-y-1 text-xs text-fg-secondary">
                معرف المشروع
                <input value={projectId} onChange={(event) => setProjectId(event.target.value)} className="input w-full" required placeholder="Project ID / الاسم المعتمد" />
              </label>
            )}
            <label className="space-y-1 text-xs text-fg-secondary">
              الوسوم (افصل بينها بفاصلة)
              <input value={tags} onChange={(event) => setTags(event.target.value)} className="input w-full" placeholder="إجراء، عميل، قرار..." />
            </label>
            <label className="space-y-1 text-xs text-fg-secondary">
              انتهاء الصلاحية (اختياري)
              <input type="date" value={retentionUntil} onChange={(event) => setRetentionUntil(event.target.value)} className="input w-full" />
            </label>
            <label className="space-y-1 text-xs text-fg-secondary md:col-span-2 xl:col-span-3">
              محتوى الذاكرة *
              <textarea value={content} onChange={(event) => setContent(event.target.value)} rows={4} maxLength={5000} required className="input w-full" placeholder="اكتب معلومة دقيقة قابلة للاسترجاع. تجنب إدخال كلمات المرور أو مفاتيح الوصول." />
            </label>
            <div className="md:col-span-2 xl:col-span-3">
              <Button type="submit" loading={saving} disabled={!content.trim() || saving}>حفظ الذاكرة</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <section className="space-y-3">
        <form onSubmit={search} className="flex flex-wrap gap-2">
          <input value={query} onChange={(event) => setQuery(event.target.value)} className="input min-w-[220px] flex-1" placeholder="ابحث في الذاكرة والمعرفة..." />
          <Button type="submit" disabled={loading}>استرجاع</Button>
          <select value={scopeFilter} onChange={(event) => setScopeFilter(event.target.value as typeof scopeFilter)} className="input w-auto min-w-[160px]">
            <option value="all">كل النطاقات المتاحة</option>
            <option value="agent_private">ذاكرة الموظف</option>
            <option value="team_shared">معرفة الفريق</option>
            <option value="project">ذاكرة المشاريع</option>
          </select>
        </form>

        {retrievalContext && (
          <Card variant="outlined">
            <CardHeader><CardTitle>السياق المسترجع</CardTitle></CardHeader>
            <CardContent><pre className="whitespace-pre-wrap break-words text-xs leading-6 text-fg-secondary">{retrievalContext}</pre></CardContent>
          </Card>
        )}

        {loading ? (
          <div className="rounded-xl border border-border-primary bg-bg-secondary p-10 text-center text-sm text-fg-tertiary">جارٍ تحميل الذاكرة...</div>
        ) : memories.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border-primary p-10 text-center text-sm text-fg-tertiary">لا توجد سجلات مطابقة للنطاق أو البحث الحالي.</div>
        ) : (
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            {memories.map((memory) => (
              <Card key={memory.id} variant="outlined">
                <CardContent className="space-y-3 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="primary">{SCOPE_LABELS[memory.scope]}</Badge>
                      <Badge>{KIND_LABELS[memory.kind]}</Badge>
                      <Badge variant={memory.importance >= 8 ? 'warning' : 'default'}>الأهمية {memory.importance}/10</Badge>
                    </div>
                    <span className="text-[10px] text-fg-tertiary">{new Date(memory.createdAt).toLocaleDateString('ar-EG')}</span>
                  </div>
                  {editingId === memory.id ? (
                    <div className="space-y-2">
                      <textarea value={editingContent} onChange={(event) => setEditingContent(event.target.value)} rows={4} className="input w-full" />
                      <input value={editingTags} onChange={(event) => setEditingTags(event.target.value)} className="input w-full" placeholder="وسوم مفصولة بفواصل" />
                      <label className="flex items-center gap-2 text-xs text-fg-secondary">
                        الأهمية
                        <input type="range" min={1} max={10} value={editingImportance} onChange={(event) => setEditingImportance(Number(event.target.value))} />
                        {editingImportance}/10
                      </label>
                      <div className="flex gap-2">
                        <Button size="xs" onClick={() => void saveEdit(memory.id)}>حفظ التعديل</Button>
                        <Button size="xs" variant="secondary" onClick={() => setEditingId(null)}>إلغاء</Button>
                      </div>
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap break-words text-sm leading-6 text-fg-primary">{memory.content}</p>
                  )}
                  <div className="flex flex-wrap gap-1">
                    {memory.tags.map((tag) => <span key={tag} className="rounded-md bg-bg-tertiary px-2 py-1 text-[10px] text-fg-tertiary">#{tag}</span>)}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-primary pt-2 text-[10px] text-fg-tertiary">
                    <span>المصدر: {memory.source} · مرات الاسترجاع: {memory.accessCount}</span>
                    <div className="flex gap-2">
                      {canEditMemory(memory) && <>
                        <Button size="xs" variant="ghost" onClick={() => beginEdit(memory)}>تعديل</Button>
                        <Button size="xs" variant="ghost" onClick={() => void archiveMemory(memory.id)}>أرشفة</Button>
                      </>}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
