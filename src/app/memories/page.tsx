'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@/components/ui/DesignSystem';

interface Agent {
  id: string;
  name: string;
  roleTitle: string;
}

interface MemoryRevision {
  id: string;
  previousContent: string;
  newContent: string;
  reason: string | null;
  revisedBy: string | null;
  createdAt: string;
}

interface Memory {
  id: string;
  agentId: string;
  kind: string;
  content: string;
  importance: number;
  source: string;
  sourceRef: string | null;
  tags: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
  deletedAt: string | null;
}

function parseTags(value: string): string[] {
  try {
    const parsed = JSON.parse(value || '[]');
    return Array.isArray(parsed) ? parsed.filter((tag): tag is string => typeof tag === 'string') : [];
  } catch {
    return [];
  }
}

export default function MemoriesPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [agentId, setAgentId] = useState('');
  const [memories, setMemories] = useState<Memory[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState('observation');
  const [content, setContent] = useState('');
  const [importance, setImportance] = useState(5);
  const [sourceRef, setSourceRef] = useState('');
  const [tags, setTags] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [editReason, setEditReason] = useState('');
  const [revisionMemoryId, setRevisionMemoryId] = useState<string | null>(null);
  const [revisions, setRevisions] = useState<MemoryRevision[]>([]);

  const load = useCallback(async (requestedAgentId?: string) => {
    setLoading(true);
    try {
      const query = requestedAgentId ? `?agentId=${encodeURIComponent(requestedAgentId)}&limit=50` : '?limit=50';
      const [memoryResponse, agentResponse] = await Promise.all([
        fetch(`/api/memories${query}`, { cache: 'no-store' }),
        fetch('/api/agents', { cache: 'no-store' }),
      ]);
      const memoryData = await memoryResponse.json().catch(() => ({}));
      if (!memoryResponse.ok || memoryData.ok === false) {
        throw new Error(memoryData.error || 'تعذر تحميل الذاكرة');
      }
      const agentData = await agentResponse.json().catch(() => ({}));
      setAgents(agentData.agents ?? []);
      setAgentId(memoryData.agentId ?? requestedAgentId ?? '');
      setMemories(memoryData.memories ?? []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل الذاكرة');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const createMemory = async (event: FormEvent) => {
    event.preventDefault();
    if (!content.trim() || saving) return;
    setSaving(true);
    try {
      const response = await fetch('/api/memories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentId,
          kind,
          content: content.trim(),
          importance,
          source: 'manual',
          sourceRef: sourceRef.trim() || null,
          tags: tags.split(',').map((tag) => tag.trim()).filter(Boolean),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(data.error || 'تعذر حفظ الذاكرة');
      setContent('');
      setSourceRef('');
      setTags('');
      await load(agentId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ الذاكرة');
    } finally {
      setSaving(false);
    }
  };

  const saveEdit = async (memory: Memory) => {
    try {
      const response = await fetch(`/api/memories/${encodeURIComponent(memory.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: editContent, reason: editReason || 'تصحيح من واجهة إدارة الذاكرة' }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(data.error || 'تعذر تحديث الذاكرة');
      setEditingId(null);
      setEditReason('');
      await load(agentId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث الذاكرة');
    }
  };

  const toggleRevisions = async (memory: Memory) => {
    if (revisionMemoryId === memory.id) {
      setRevisionMemoryId(null);
      setRevisions([]);
      return;
    }
    try {
      const response = await fetch(`/api/memories/${encodeURIComponent(memory.id)}`, { cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(data.error || 'تعذر تحميل سجل التصحيحات');
      setRevisionMemoryId(memory.id);
      setRevisions(data.revisions ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل سجل التصحيحات');
    }
  };

  const deleteMemory = async (memory: Memory) => {
    if (!window.confirm('سيتم إخفاء هذه الذاكرة من الاسترجاع مع الاحتفاظ بسجل التدقيق. متابعة؟')) return;
    try {
      const response = await fetch(`/api/memories/${encodeURIComponent(memory.id)}`, { method: 'DELETE' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(data.error || 'تعذر حذف الذاكرة');
      await load(agentId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حذف الذاكرة');
    }
  };

  return (
    <main className="mx-auto w-full max-w-6xl space-y-5 p-4 md:p-6" dir="rtl">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-fg-primary">ذاكرة الفريق</h1>
          <p className="mt-1 text-sm text-fg-secondary">ذاكرة خاصة بكل موظف مع مصدر واضح وسجل تصحيحات وحذف آمن</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="primary">{memories.length} سجل نشط</Badge>
          <Button variant="secondary" size="sm" onClick={() => void load(agentId || undefined)} disabled={loading}>تحديث</Button>
        </div>
      </header>

      {error && <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</div>}

      <Card variant="outlined">
        <CardHeader><CardTitle>نطاق الذاكرة</CardTitle></CardHeader>
        <CardContent>
          <label className="block max-w-xl space-y-1 text-xs text-fg-secondary">
            الموظف
            <select value={agentId} onChange={(event) => { setAgentId(event.target.value); void load(event.target.value); }} className="input w-full">
              {agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name} — {agent.roleTitle}</option>)}
            </select>
          </label>
          <p className="mt-2 text-[11px] text-fg-tertiary">الموظف يستطيع قراءة وتعديل ذاكرته الخاصة فقط. صلاحية المالك/النظام تسمح باختيار موظف آخر.</p>
        </CardContent>
      </Card>

      <Card variant="outlined">
        <CardHeader><CardTitle>إضافة ذاكرة</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={createMemory} className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <label className="space-y-1 text-xs text-fg-secondary">
              النوع
              <select value={kind} onChange={(event) => setKind(event.target.value)} className="input w-full">
                <option value="observation">ملاحظة</option>
                <option value="preference">تفضيل</option>
                <option value="decision">قرار</option>
                <option value="lesson">درس مستفاد</option>
                <option value="procedure">إجراء</option>
                <option value="fact">حقيقة</option>
              </select>
            </label>
            <label className="space-y-1 text-xs text-fg-secondary">
              الأهمية: {importance}/10
              <input type="range" min="1" max="10" value={importance} onChange={(event) => setImportance(Number(event.target.value))} className="w-full" />
            </label>
            <label className="space-y-1 text-xs text-fg-secondary md:col-span-2">
              محتوى الذاكرة
              <textarea value={content} onChange={(event) => setContent(event.target.value)} rows={4} maxLength={8000} className="input w-full" placeholder="اكتب معلومة ثابتة أو قرارًا أو تفضيلًا يستحق الاحتفاظ به..." required />
            </label>
            <label className="space-y-1 text-xs text-fg-secondary">
              مرجع المصدر (اختياري)
              <input value={sourceRef} onChange={(event) => setSourceRef(event.target.value)} className="input w-full" placeholder="رابط، رقم مهمة، أو معرف محادثة" />
            </label>
            <label className="space-y-1 text-xs text-fg-secondary">
              الوسوم (افصل بينها بفاصلة)
              <input value={tags} onChange={(event) => setTags(event.target.value)} className="input w-full" placeholder="مشروع، قرار، تفضيل" />
            </label>
            <div className="md:col-span-2">
              <Button type="submit" loading={saving} disabled={saving || !content.trim()}>حفظ الذاكرة</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-fg-primary">السجلات المحفوظة</h2>
        {loading ? <p className="py-8 text-center text-sm text-fg-tertiary">جارٍ تحميل الذاكرة...</p> : memories.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border-primary p-10 text-center text-sm text-fg-tertiary">لا توجد ذكريات نشطة لهذا الموظف.</div>
        ) : memories.map((memory) => (
          <Card key={memory.id} variant="outlined">
            <CardContent className="space-y-3 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge>{memory.kind}</Badge>
                <Badge variant={memory.importance >= 8 ? 'warning' : 'default'}>الأهمية {memory.importance}/10</Badge>
                <span className="text-[11px] text-fg-tertiary">المصدر: {memory.source}{memory.sourceRef ? ` · ${memory.sourceRef}` : ''}</span>
                <span className="mr-auto text-[10px] text-fg-tertiary">{new Date(memory.updatedAt || memory.createdAt).toLocaleDateString('ar-EG')}</span>
              </div>
              {editingId === memory.id ? (
                <div className="space-y-2">
                  <textarea value={editContent} onChange={(event) => setEditContent(event.target.value)} rows={4} maxLength={8000} className="input w-full" />
                  <input value={editReason} onChange={(event) => setEditReason(event.target.value)} className="input w-full" placeholder="سبب التصحيح (اختياري)" />
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => void saveEdit(memory)} disabled={!editContent.trim()}>حفظ التصحيح</Button>
                    <Button size="sm" variant="secondary" onClick={() => setEditingId(null)}>إلغاء</Button>
                  </div>
                </div>
              ) : (
                <p className="whitespace-pre-wrap break-words text-sm leading-6 text-fg-primary">{memory.content}</p>
              )}
              {parseTags(memory.tags).length > 0 && <div className="flex flex-wrap gap-1">{parseTags(memory.tags).map((tag) => <span key={tag} className="rounded-full bg-bg-tertiary px-2 py-0.5 text-[10px] text-fg-secondary">{tag}</span>)}</div>}
              {editingId !== memory.id && (
                <div className="flex flex-wrap gap-2 border-t border-border-primary pt-2">
                  <Button size="xs" variant="secondary" onClick={() => { setEditingId(memory.id); setEditContent(memory.content); }}>تصحيح</Button>
                  <Button size="xs" variant="ghost" onClick={() => void toggleRevisions(memory)}>سجل التصحيحات</Button>
                  <Button size="xs" variant="ghost" onClick={() => void deleteMemory(memory)}>إخفاء من الذاكرة</Button>
                </div>
              )}
              {revisionMemoryId === memory.id && (
                <div className="space-y-2 rounded-lg bg-bg-tertiary p-3">
                  <p className="text-xs font-bold text-fg-secondary">سجل التصحيحات</p>
                  {revisions.length === 0 ? <p className="text-xs text-fg-tertiary">لا توجد تصحيحات سابقة.</p> : revisions.map((revision) => (
                    <div key={revision.id} className="space-y-1 border-b border-border-primary pb-2 last:border-0">
                      <p className="text-[10px] text-fg-tertiary">{new Date(revision.createdAt).toLocaleString('ar-EG')} {revision.reason ? `· ${revision.reason}` : ''}</p>
                      <p className="whitespace-pre-wrap text-xs text-fg-secondary">السابق: {revision.previousContent}</p>
                      <p className="whitespace-pre-wrap text-xs text-fg-primary">الجديد: {revision.newContent}</p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </section>
    </main>
  );
}
