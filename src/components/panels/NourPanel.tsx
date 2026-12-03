"use client";

import { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle, Badge, Button } from "@/components/ui/DesignSystem";
import { Led } from "@/components/ui/Pixel";
import type { OfficeState } from "@/lib/types";
import { formatDateTimeAr as formatArabicDate } from "@/lib/utils";

export function NourPanel({ state, onChanged }: { state: OfficeState; onChanged: () => void }) {
  const stats = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    const ordersToday = state.orders.filter(o => new Date(o.createdAt) >= today).length;
    const injectedToday = state.orders.filter(o => o.status === "injected" && new Date(o.updatedAt) >= today).length;
    const needsReview = state.orders.filter(o => o.status === "needs_review").length;
    const pendingApprovals = state.approvals.filter(a => a.status === "pending").length;
    const newInbox = state.inbox.filter(i => i.status === "new").length;
    const processing = state.orders.filter(o => o.status === "injecting").length;
    const draft = state.orders.filter(o => o.status === "draft").length;
    
    const autoApproved = state.orders.filter(o => o.autoApprove && o.status === "injected").length;
    const manualApproved = state.orders.filter(o => !o.autoApprove && o.status === "injected").length;
    
    const avgConfidence = state.orders
      .filter(o => o.confidence !== undefined && o.confidence !== null)
      .reduce((sum, o) => sum + (o.confidence || 0), 0) / 
      Math.max(1, state.orders.filter(o => o.confidence !== undefined && o.confidence !== null).length);
    
    return {
      ordersToday, injectedToday, needsReview, pendingApprovals, newInbox,
      processing, draft, autoApproved, manualApproved, avgConfidence: Math.round(avgConfidence * 100)
    };
  }, [state]);

  const brandStats = useMemo(() => {
    const brands: Record<string, { total: number; injected: number; avgConf: number }> = {};
    state.orders.forEach(o => {
      const brand = o.brand || "غير محدد";
      if (!brands[brand]) brands[brand] = { total: 0, injected: 0, avgConf: 0 };
      brands[brand].total++;
      if (o.status === "injected") brands[brand].injected++;
      if (o.confidence) brands[brand].avgConf += o.confidence;
    });
    Object.values(brands).forEach(b => b.avgConf = Math.round((b.avgConf / Math.max(1, b.total)) * 100));
    return brands;
  }, [state.orders]);

  const productTypeStats = useMemo(() => {
    const types: Record<string, number> = {};
    state.orders.forEach(o => {
      const type = o.deviceType || "غير محدد";
      types[type] = (types[type] || 0) + 1;
    });
    return types;
  }, [state.orders]);

  const agentWorkload = useMemo(() => {
    return state.agents.map(a => ({
      name: a.name,
      id: a.id,
      status: a.status,
      currentTask: a.currentTask,
      queue: a.id === "ops" ? stats.newInbox : stats.pendingApprovals
    }));
  }, [state.agents, stats]);

  return (
    <div className="flex flex-col gap-4 h-full min-h-[700px] overflow-auto">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-bg-secondary/50 backdrop-blur border border-border-primary/50 rounded-xl">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-gradient-to-br from-brand-secondary to-brand-primary">
            <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
          </div>
          <div>
            <h1 className="font-black text-lg text-fg-primary">مديرة العمليات - نور</h1>
            <p className="text-[11px] text-fg-tertiary">مراقبة شاملة • قرارات الحقن • تقارير الأداء</p>
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={onChanged} className="gap-1">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
          <span>تحديث</span>
        </Button>
      </div>

      {/* Key Metrics */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
        <Card className="p-4 text-center hover:shadow-lg transition-shadow">
          <div className="flex items-center justify-center gap-1 mb-1">
            <Led tone={stats.newInbox > 0 ? "amber" : "green"} />
            <span className="text-lg">📥</span>
          </div>
          <p className="font-black text-2xl text-fg-primary">{stats.newInbox}</p>
          <p className="text-[11px] text-fg-tertiary">وارد جديد</p>
        </Card>
        <Card className="p-4 text-center hover:shadow-lg transition-shadow">
          <div className="flex items-center justify-center gap-1 mb-1">
            <Led tone={stats.needsReview > 0 ? "amber" : "green"} />
            <span className="text-lg">🧾</span>
          </div>
          <p className="font-black text-2xl text-fg-primary">{stats.needsReview}</p>
          <p className="text-[11px] text-fg-tertiary">تحتاج مراجعة</p>
        </Card>
        <Card className="p-4 text-center hover:shadow-lg transition-shadow">
          <div className="flex items-center justify-center gap-1 mb-1">
            <Led tone={stats.pendingApprovals > 0 ? "amber" : "green"} />
            <span className="text-lg">🛡️</span>
          </div>
          <p className="font-black text-2xl text-fg-primary">{stats.pendingApprovals}</p>
          <p className="text-[11px] text-fg-tertiary">موافقات معلقة</p>
        </Card>
        <Card className="p-4 text-center hover:shadow-lg transition-shadow">
          <div className="flex items-center justify-center gap-1 mb-1">
            <Led tone="cyan" />
            <span className="text-lg">📊</span>
          </div>
          <p className="font-black text-2xl text-brand-primary">{stats.ordersToday}</p>
          <p className="text-[11px] text-fg-tertiary">طلبات اليوم</p>
        </Card>
        <Card className="p-4 text-center hover:shadow-lg transition-shadow">
          <div className="flex items-center justify-center gap-1 mb-1">
            <Led tone="green" />
            <span className="text-lg">✅</span>
          </div>
          <p className="font-black text-2xl text-green-400">{stats.injectedToday}</p>
          <p className="text-[11px] text-fg-tertiary">محقون اليوم</p>
        </Card>
        <Card className="p-4 text-center hover:shadow-lg transition-shadow">
          <div className="flex items-center justify-center gap-1 mb-1">
            <Led tone="cyan" />
            <span className="text-lg">⚙️</span>
          </div>
          <p className="font-black text-2xl text-brand-primary">{stats.processing}</p>
          <p className="text-[11px] text-fg-tertiary">قيد المعالجة</p>
        </Card>
        <Card className="p-4 text-center hover:shadow-lg transition-shadow">
          <div className="flex items-center justify-center gap-1 mb-1">
            <Led tone="idle" />
            <span className="text-lg">📝</span>
          </div>
          <p className="font-black text-2xl text-fg-secondary">{stats.draft}</p>
          <p className="text-[11px] text-fg-tertiary">مسودات</p>
        </Card>
        <Card className="p-4 text-center hover:shadow-lg transition-shadow">
          <div className="flex items-center justify-center gap-1 mb-1">
            <Led tone={stats.avgConfidence >= 90 ? "green" : stats.avgConfidence >= 70 ? "amber" : "amber"} />
            <span className="text-lg">🎯</span>
          </div>
          <p className="font-black text-2xl text-fg-primary">{stats.avgConfidence}%</p>
          <p className="text-[11px] text-fg-tertiary">ثقة متوسطة</p>
        </Card>
      </div>

      {/* Main Grid */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left Column - 8 cols */}
        <div className="lg:col-span-8 space-y-4">
          {/* Auto vs Manual Injection */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-brand-primary/10 text-brand-primary">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                </div>
                <CardTitle className="text-base">الحقن التلقائي vs اليدوي</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-4 p-0 pt-4">
              <div className="p-4 border-r border-border-primary/50 text-center">
                <div className="text-4xl font-black text-green-400">{stats.autoApproved}</div>
                <div className="text-[11px] text-fg-tertiary mt-1">تلقائي (ثقة ≥ 90%)</div>
                <div className="mt-3 h-2 bg-bg-tertiary rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-green-500 rounded-full transition-all duration-500" 
                    style={{ width: `${stats.autoApproved + stats.manualApproved > 0 ? Math.round(stats.autoApproved / (stats.autoApproved + stats.manualApproved) * 100) : 0}%` }}
                  />
                </div>
                <div className="text-[10px] text-fg-tertiary mt-1">
                  {stats.autoApproved + stats.manualApproved > 0 
                    ? `${Math.round(stats.autoApproved / (stats.autoApproved + stats.manualApproved) * 100)}% من الإجمالي`
                    : "لا توجد بيانات"}
                </div>
              </div>
              <div className="p-4 text-center">
                <div className="text-4xl font-black text-brand-primary">{stats.manualApproved}</div>
                <div className="text-[11px] text-fg-tertiary mt-1">يدوي (مراجعة مدير)</div>
                <div className="mt-3 h-2 bg-bg-tertiary rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-brand-primary rounded-full transition-all duration-500" 
                    style={{ width: `${stats.autoApproved + stats.manualApproved > 0 ? Math.round(stats.manualApproved / (stats.autoApproved + stats.manualApproved) * 100) : 0}%` }}
                  />
                </div>
                <div className="text-[10px] text-fg-tertiary mt-1">
                  {stats.autoApproved + stats.manualApproved > 0 
                    ? `${Math.round(stats.manualApproved / (stats.autoApproved + stats.manualApproved) * 100)}% من الإجمالي`
                    : "لا توجد بيانات"}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Brands Distribution */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-brand-secondary/10 text-brand-secondary">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7c0-.512.195-1.024.586-1.414L12 1" />
                  </svg>
                </div>
                <CardTitle className="text-base">توزيع الماركات</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="divide-y divide-border-primary/50 max-h-[300px] overflow-y-auto">
                {Object.entries(brandStats).length === 0 ? (
                  <div className="p-4 text-center text-fg-tertiary">لا توجد بيانات</div>
                ) : (
                  Object.entries(brandStats).map(([brand, data]) => (
                    <div key={brand} className="p-4 hover:bg-bg-secondary transition-colors">
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-fg-primary truncate">{brand}</p>
                          <p className="text-[11px] text-fg-tertiary">{data.injected} / {data.total} محقون</p>
                        </div>
                        <Badge variant="default" className="text-[10px] whitespace-nowrap">
                          ثقة: {data.avgConf}%
                        </Badge>
                      </div>
                      <div className="h-2 bg-bg-tertiary rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-brand-primary rounded-full transition-all duration-500" 
                          style={{ width: `${data.total > 0 ? Math.round(data.injected / data.total * 100) : 0}%` }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>

          {/* Product Types */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-green-500/10 text-green-400">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                  </svg>
                </div>
                <CardTitle className="text-base">أنواع المنتجات</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="p-4 flex flex-wrap gap-2">
                {Object.entries(productTypeStats).length === 0 ? (
                  <span className="text-fg-tertiary text-sm">لا توجد بيانات</span>
                ) : (
                  Object.entries(productTypeStats).map(([type, count]) => (
                    <Badge key={type} variant="default" className="text-[11px] gap-1 border border-border-primary/50">
                      <span>{type}</span>
                      <span className="font-bold text-brand-primary">{count}</span>
                    </Badge>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column - 4 cols */}
        <div className="lg:col-span-4 space-y-4">
          {/* Team Status */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-brand-primary/10 text-brand-primary">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                  </svg>
                </div>
                <CardTitle className="text-base">فريق العمل</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="divide-y divide-border-primary/50">
                {agentWorkload.map(agent => (
                  <div key={agent.id} className="p-4 hover:bg-bg-secondary transition-colors">
                    <div className="flex items-center gap-3 mb-2">
                      <div className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
                        agent.id === "ops" 
                          ? "border-brand-primary/30 bg-brand-primary/10" 
                          : "border-brand-secondary/30 bg-brand-secondary/10"
                      }`}>
                        <span className="font-sans text-sm font-black text-brand-primary">
                          {agent.id === "ops" ? "ن" : "خ"}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-sm text-fg-primary">{agent.name}</p>
                        <p className="text-[10px] text-fg-tertiary">
                          {agent.id === "ops" ? "مديرة العمليات" : "تشغيل السلطان"}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Led tone={agent.status === "working" ? "green" : agent.status === "waiting" ? "amber" : "idle"} />
                        {agent.queue > 0 && (
                          <Badge variant={agent.status === "working" ? "success" : "warning"} className="text-[9px]">
                            {agent.queue}
                          </Badge>
                        )}
                      </div>
                    </div>
                    <div className="text-[11px] text-fg-secondary font-mono bg-bg-tertiary px-2 py-1.5 rounded truncate">
                      {agent.currentTask || `الحالة: ${agent.status === "working" ? "نشط" : agent.status === "waiting" ? "في الانتظار" : "غير نشط"}`}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Quick Actions */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                </div>
                <CardTitle className="text-base">إجراءات سريعة</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="p-4 space-y-2">
                <Button variant="primary" className="w-full justify-center gap-2" onClick={onChanged}>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                  <span>تحديث شامل</span>
                </Button>
                <Button variant="outline" className="w-full justify-center gap-2 border-amber-500/30 text-amber-400 hover:bg-amber-500/5">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg>
                  <span>مراجعة جميع الطلبات المعلقة</span>
                </Button>
                <Button variant="outline" className="w-full justify-center gap-2 border-green-500/30 text-green-400 hover:bg-green-500/5">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h18M3 14h18m-9-4v8m-7 0h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
                  <span>تصدير تقرير اليوم</span>
                </Button>
                <Button variant="outline" className="w-full justify-center gap-2 border-brand-primary/30 text-brand-primary hover:bg-brand-primary/5">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                  <span>إعدادات الثقة</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}