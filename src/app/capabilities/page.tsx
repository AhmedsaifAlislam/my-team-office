'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';

type Agent = { id: string; name: string; roleTitle?: string };
type Grant = {
  id: string; agentId: string; capability: string; resourceScope: string;
  grantedBy: string; reason: string | null; expiresAt: string | null;
  revokedAt: string | null; createdAt: string; updatedAt: string;
};

function defaultExpiry() {
  const value = new Date(Date.now() + 24 * 60 * 60 * 1000);
  value.setMinutes(value.getMinutes() - value.getTimezoneOffset());
  return value.toISOString().slice(0, 16);
}

export default function CapabilitiesPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [capabilities, setCapabilities] = useState<string[]>([]);
  const [grants, setGrants] = useState<Grant[]>([]);
  const [agentId, setAgentId] = useState('');
  const [capability, setCapability] = useState('');
  const [resourceScope, setResourceScope] = useState('');
  const [expiresAt, setExpiresAt] = useState(defaultExpiry);
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyGrantId, setBusyGrantId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const agentNames = useMemo(() => new Map(agents.map((agent) => [agent.id, agent.name])), [agents]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [agentsResponse, grantsResponse] = await Promise.all([
        fetch('/api/agents', { cache: 'no-store' }),
        fetch('/api/governance/capabilities', { cache: 'no-store' }),
      ]);
      const [agentsData, grantsData] = await Promise.all([
        agentsResponse.json().catch(() => ({})),
        grantsResponse.json().catch(() => ({})),
      ]);
      if (!agentsResponse.ok) throw new Error(agentsData.error || 'تعذر تحميل قائمة الموظفين');
      if (!grantsResponse.ok) throw new Error(grantsData.error || 'إدارة التفويضات متاحة للمالك أو النظام فقط');
      const nextAgents = Array.isArray(agentsData.agents) ? agentsData.agents : [];
      const nextCapabilities = Array.isArray(grantsData.capabilities) ? grantsData.capabilities : [];
      setAgents(nextAgents);
      setCapabilities(nextCapabilities);
      setGrants(Array.isArray(grantsData.grants) ? grantsData.grants : []);
      if (!agentId && nextAgents[0]?.id) setAgentId(nextAgents[0].id);
      if (!capability && nextCapabilities[0]) setCapability(nextCapabilities[0]);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل بيانات التفويضات');
    } finally {
      setLoading(false);
    }
  }, [agentId, capability]);

  useEffect(() => { void load(); }, [load]);

  async function createGrant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch('/api/governance/capabilities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentId,
          capability,
          resourceScope: resourceScope.trim(),
          expiresAt: new Date(expiresAt).toISOString(),
          reason: reason.trim(),
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'تعذر إصدار التفويض');
      setResourceScope('');
      setReason('');
      setExpiresAt(defaultExpiry());
      setNotice('تم إصدار التفويض وتسجيله في سجل المراجعة');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إصدار التفويض');
    } finally {
      setSaving(false);
    }
  }

  async function revokeGrant(id: string) {
    if (!window.confirm('تأكيد إلغاء هذا التفويض؟ لن يستطيع الوكيل استخدامه بعد الإلغاء.')) return;
    setBusyGrantId(id);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/governance/capabilities/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'تعذر إلغاء التفويض');
      setNotice('تم إلغاء التفويض');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إلغاء التفويض');
    } finally {
      setBusyGrantId(null);
    }
  }

  return (
    <main dir="rtl" className="mx-auto w-full max-w-6xl space-y-5 p-4 md:p-6">
      <header>
        <h1 className="text-2xl font-bold text-fg-primary">حوكمة قدرات الوكلاء</h1>
        <p className="mt-1 text-sm text-fg-secondary">إصدار صلاحيات محددة لكل وكيل، بنطاق مورد ومدة انتهاء وسبب موثق. لا توجد صلاحيات افتراضية.</p>
      </header>

      {error && <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-300">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">{notice}</div>}

      <form onSubmit={createGrant} className="space-y-4 rounded-xl border border-border-primary bg-bg-secondary p-4">
        <h2 className="font-semibold">إصدار تفويض جديد</h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <label className="space-y-1 text-xs">
            <span className="block text-fg-secondary">الوكيل</span>
            <select required value={agentId} onChange={(event) => setAgentId(event.target.value)} className="w-full rounded-lg border border-border-primary bg-bg-primary p-2 text-sm">
              <option value="">اختر الوكيل</option>
              {agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name} — {agent.roleTitle ?? agent.id}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="block text-fg-secondary">القدرة</span>
            <select required value={capability} onChange={(event) => setCapability(event.target.value)} className="w-full rounded-lg border border-border-primary bg-bg-primary p-2 text-sm">
              {capabilities.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="block text-fg-secondary">نطاق المورد</span>
            <input required minLength={1} maxLength={256} value={resourceScope} onChange={(event) => setResourceScope(event.target.value)} placeholder="task:123 أو bridge.jobs/erp*" dir="ltr" className="w-full rounded-lg border border-border-primary bg-bg-primary p-2 text-sm" />
            <span className="block text-[10px] text-fg-tertiary">استخدم معرفًا دقيقًا أو بادئة تنتهي بعلامة *؛ النطاق العام * مرفوض.</span>
          </label>
          <label className="space-y-1 text-xs">
            <span className="block text-fg-secondary">تاريخ انتهاء التفويض</span>
            <input required type="datetime-local" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} className="w-full rounded-lg border border-border-primary bg-bg-primary p-2 text-sm" />
            <span className="block text-[10px] text-fg-tertiary">الحد الأقصى 90 يومًا.</span>
          </label>
        </div>
        <label className="block space-y-1 text-xs">
          <span className="text-fg-secondary">سبب التفويض</span>
          <textarea required minLength={8} maxLength={500} rows={3} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="ما المهمة التي تستلزم هذه القدرة؟ ولماذا يحتاجها هذا الوكيل؟" className="w-full rounded-lg border border-border-primary bg-bg-primary p-2 text-sm" />
        </label>
        <button type="submit" disabled={saving || loading || !agentId || !capability || !resourceScope.trim() || reason.trim().length < 8} className="rounded-lg bg-brand-primary px-4 py-2 text-sm font-semibold text-bg-primary disabled:opacity-50">
          {saving ? 'جارٍ إصدار التفويض...' : 'إصدار التفويض'}
        </button>
      </form>

      <section className="space-y-3 rounded-xl border border-border-primary bg-bg-secondary p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-semibold">سجل التفويضات</h2>
          <button type="button" onClick={() => void load()} disabled={loading} className="rounded-lg border border-border-primary px-3 py-1.5 text-xs">تحديث</button>
        </div>
        {loading ? <p className="text-sm text-fg-tertiary">جارٍ تحميل التفويضات...</p> :
          grants.length === 0 ? <p className="text-sm text-fg-tertiary">لا توجد تفويضات مسجلة.</p> :
          <div className="space-y-2">
            {grants.map((grant) => {
              const expired = grant.expiresAt ? new Date(grant.expiresAt).getTime() <= Date.now() : true;
              const active = !grant.revokedAt && !expired;
              return (
                <article key={grant.id} className="space-y-2 rounded-lg border border-border-primary p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-all text-sm font-semibold">{agentNames.get(grant.agentId) ?? grant.agentId} · {grant.capability}</p>
                      <p dir="ltr" className="break-all text-xs text-fg-secondary">{grant.resourceScope}</p>
                    </div>
                    <span className={`rounded-full px-2 py-1 text-[10px] ${active ? 'bg-emerald-500/15 text-emerald-400' : 'bg-bg-tertiary text-fg-tertiary'}`}>{grant.revokedAt ? 'ملغى' : expired ? 'منتهي' : 'نشط'}</span>
                  </div>
                  <p className="text-xs text-fg-secondary">{grant.reason || 'بدون سبب مسجل'}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-fg-tertiary">
                    <span>الانتهاء: {grant.expiresAt ? new Date(grant.expiresAt).toLocaleString('ar-EG') : 'غير محدد'}</span>
                    {active && <button type="button" onClick={() => void revokeGrant(grant.id)} disabled={busyGrantId === grant.id} className="rounded border border-rose-500/40 px-3 py-1 text-rose-300 disabled:opacity-50">{busyGrantId === grant.id ? 'جارٍ الإلغاء...' : 'إلغاء التفويض'}</button>}
                  </div>
                </article>
              );
            })}
          </div>}
      </section>
    </main>
  );
}
