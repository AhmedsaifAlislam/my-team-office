'use client';

import { useCallback, useEffect, useState } from 'react';

interface AgentOption { id: string; name: string; roleTitle: string; }
interface Grant {
  id: string; agentId: string; taskId: string | null; capability: string; resource: string;
  reason: string; status: string; maxUses: number; usedCount: number; expiresAt: string;
  grantedBy: string; createdAt: string; revokedAt: string | null;
}
interface CapabilityDefinition { risk: string; description: string; resourcePrefix: string; }
type Manifest = Record<string, CapabilityDefinition>;

const expiryDefault = () => {
  const value = new Date(Date.now() + 24 * 60 * 60 * 1000);
  value.setMinutes(value.getMinutes() - value.getTimezoneOffset());
  return value.toISOString().slice(0, 16);
};

export default function CapabilitiesPage() {
  const [agents, setAgents] = useState<AgentOption[]>([]);
  const [manifest, setManifest] = useState<Manifest>({});
  const [grants, setGrants] = useState<Grant[]>([]);
  const [agentId, setAgentId] = useState('');
  const [capability, setCapability] = useState('bridge.erp.inject');
  const [resource, setResource] = useState('');
  const [taskId, setTaskId] = useState('');
  const [expiresAt, setExpiresAt] = useState(expiryDefault);
  const [maxUses, setMaxUses] = useState('1');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [agentResponse, grantResponse] = await Promise.all([
        fetch('/api/agents', { cache: 'no-store' }),
        fetch('/api/capabilities', { cache: 'no-store' }),
      ]);
      const [agentData, grantData] = await Promise.all([
        agentResponse.json().catch(() => ({})),
        grantResponse.json().catch(() => ({})),
      ]);
      if (!agentResponse.ok) throw new Error(agentData.error || 'تعذر تحميل الموظفين');
      if (!grantResponse.ok) throw new Error(grantData.error || 'هذه الصفحة متاحة للمالك فقط');
      setAgents(agentData.agents ?? []);
      setGrants(grantData.grants ?? []);
      setManifest(grantData.manifest ?? {});
      if (!agentId && agentData.agents?.[0]?.id) setAgentId(agentData.agents[0].id);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل التفويضات');
    } finally {
      setLoading(false);
    }
  }, [agentId]);

  useEffect(() => { void load(); }, [load]);

  const createGrant = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch('/api/capabilities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentId,
          taskId: taskId.trim() || null,
          capability,
          resource,
          expiresAt: new Date(expiresAt).toISOString(),
          maxUses: Number(maxUses),
          reason,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'تعذر إنشاء التفويض');
      setResource('');
      setTaskId('');
      setReason('');
      setNotice('تم إنشاء التفويض وتسجيله في سجل المراجعة');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء التفويض');
    } finally {
      setSaving(false);
    }
  };

  const revoke = async (id: string) => {
    if (!window.confirm('هل تريد إلغاء هذا التفويض فورًا؟')) return;
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/capabilities/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'تعذر إلغاء التفويض');
      setNotice('تم إلغاء التفويض');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إلغاء التفويض');
    }
  };

  const selected = manifest[capability];

  return (
    <main className="mx-auto w-full max-w-6xl space-y-5 p-4 md:p-6" dir="rtl">
      <header>
        <h1 className="text-2xl font-bold text-fg-primary">تفويضات وقدرات الوكلاء</h1>
        <p className="mt-1 text-sm text-fg-secondary">كل تفويض محدد بموظف وموارد ومدة وعدد استخدامات. الأصل هو المنع ما لم يصدر تفويض صريح.</p>
      </header>

      {error && <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-300">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">{notice}</div>}

      <form onSubmit={createGrant} className="rounded-xl border border-border-primary bg-bg-secondary p-4 space-y-4">
        <h2 className="font-semibold">إصدار تفويض جديد</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="space-y-1 text-xs">
            <span className="text-fg-secondary">الموظف</span>
            <select required value={agentId} onChange={(e) => setAgentId(e.target.value)} className="w-full rounded-lg border border-border-primary bg-bg-primary p-2 text-sm">
              <option value="">اختر الموظف</option>
              {agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name} — {agent.roleTitle}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-fg-secondary">القدرة</span>
            <select required value={capability} onChange={(e) => { setCapability(e.target.value); setResource(''); }} className="w-full rounded-lg border border-border-primary bg-bg-primary p-2 text-sm">
              {Object.entries(manifest).map(([key, item]) => <option key={key} value={key}>{key} — {item.description}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-fg-secondary">المورد المحدد</span>
            <input required value={resource} onChange={(e) => setResource(e.target.value)} placeholder={selected ? selected.resourcePrefix + 'internal-id' : 'order:<id>'} className="w-full rounded-lg border border-border-primary bg-bg-primary p-2 text-sm" dir="ltr" />
            {selected && <span className="block text-[10px] text-fg-tertiary">يجب أن يبدأ بـ {selected.resourcePrefix} — مستوى الخطورة: {selected.risk}</span>}
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-fg-secondary">معرّف المهمة (اختياري)</span>
            <input value={taskId} onChange={(e) => setTaskId(e.target.value)} placeholder="task-id" className="w-full rounded-lg border border-border-primary bg-bg-primary p-2 text-sm" dir="ltr" />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-fg-secondary">ينتهي التفويض في</span>
            <input type="datetime-local" required value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} className="w-full rounded-lg border border-border-primary bg-bg-primary p-2 text-sm" />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-fg-secondary">الحد الأقصى للاستخدام</span>
            <input type="number" required min="1" max="1000" value={maxUses} onChange={(e) => setMaxUses(e.target.value)} className="w-full rounded-lg border border-border-primary bg-bg-primary p-2 text-sm" />
          </label>
        </div>
        <label className="block space-y-1 text-xs">
          <span className="text-fg-secondary">سبب التفويض</span>
          <textarea required minLength={5} maxLength={500} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} className="w-full rounded-lg border border-border-primary bg-bg-primary p-2 text-sm" placeholder="اذكر سبب الحاجة إلى هذه القدرة وحدود استخدامها" />
        </label>
        <button type="submit" disabled={saving || !agentId || !resource || !reason} className="rounded-lg bg-brand-primary px-4 py-2 text-sm font-semibold text-bg-primary disabled:opacity-50">
          {saving ? 'جارٍ الإصدار...' : 'إصدار التفويض'}
        </button>
      </form>

      <section className="rounded-xl border border-border-primary bg-bg-secondary p-4">
        <div className="flex items-center justify-between gap-3 mb-3">
          <h2 className="font-semibold">سجل التفويضات</h2>
          <button type="button" onClick={() => void load()} disabled={loading} className="rounded-lg border border-border-primary px-3 py-1.5 text-xs">تحديث</button>
        </div>
        {loading ? <p className="text-xs text-fg-tertiary">جارٍ التحميل...</p> : grants.length === 0 ? <p className="text-xs text-fg-tertiary">لا توجد تفويضات مسجلة</p> : (
          <div className="space-y-2">
            {grants.map((grant) => (
              <article key={grant.id} className="rounded-lg border border-border-primary p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{agents.find((agent) => agent.id === grant.agentId)?.name ?? grant.agentId} · {grant.capability}</p>
                    <p className="text-[11px] text-fg-secondary break-all" dir="ltr">{grant.resource}</p>
                  </div>
                  <span className={`rounded-full px-2 py-1 text-[10px] ${grant.status === 'active' && !grant.revokedAt && new Date(grant.expiresAt).getTime() > Date.now() && grant.usedCount < grant.maxUses ? 'bg-emerald-500/15 text-emerald-400' : 'bg-bg-tertiary text-fg-tertiary'}`}>
                    {grant.status === 'revoked' ? 'ملغى' : grant.usedCount >= grant.maxUses ? 'اكتمل الاستخدام' : new Date(grant.expiresAt).getTime() <= Date.now() ? 'منتهي' : 'نشط'}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-fg-tertiary">
                  <span>الاستخدام: {grant.usedCount}/{grant.maxUses} · الانتهاء: {new Date(grant.expiresAt).toLocaleString('ar-EG')}</span>
                  {grant.status === 'active' && !grant.revokedAt && <button type="button" onClick={() => void revoke(grant.id)} className="rounded-md border border-rose-500/40 px-2 py-1 text-rose-400">إلغاء فوري</button>}
                </div>
                <p className="mt-1 text-[10px] text-fg-secondary">{grant.reason}</p>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
