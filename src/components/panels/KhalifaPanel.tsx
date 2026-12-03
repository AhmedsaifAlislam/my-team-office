"use client";

import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, Badge, Button } from "@/components/ui/DesignSystem";
import { Led } from "@/components/ui/Pixel";
import type { OfficeState, Order, InboxItem } from "@/lib/types";
import { api } from "@/lib/client/api";
import { formatDateTimeAr as formatArabicDate } from "@/lib/utils";

export function KhalifaPanel({ state, onChanged, onNotify }: { state: OfficeState; onChanged: () => void; onNotify: (text: string, tone?: "ok" | "err") => void }) {
  const [activeTab, setActiveTab] = useState<"orders" | "messages" | "capture" | "memories">("orders");
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  const orders = useMemo(() => state.orders.filter(o => o.status !== "injected" || o.autoApprove), [state.orders]);
  const injectedOrders = useMemo(() => state.orders.filter(o => o.status === "injected" && !o.autoApprove), [state.orders]);
  const sultanMessages = useMemo(() => state.inbox.filter(i => i.rawText?.includes("السلطان") || i.rawText?.includes("سلطان") || i.rawText?.includes("CAS")), [state.inbox]);
  const newMessages = useMemo(() => state.inbox.filter(i => i.status === "new"), [state.inbox]);

  const captureStats = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return {
      capturedToday: state.inbox.filter(i => new Date(i.createdAt) >= today).length,
      processedToday: state.orders.filter(o => new Date(o.createdAt) >= today).length,
      autoInjected: state.orders.filter(o => o.autoApprove && o.status === "injected" && new Date(o.updatedAt) >= today).length,
      pendingReview: state.orders.filter(o => o.status === "needs_review").length,
    };
  }, [state]);

  const handleCapture = async () => {
    try {
      onNotify("⚡ جاري الالتقاط من Messenger...", "ok");
      const res = await fetch("/api/bridge/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "capture_messages", payload: { source: "messenger", auto: true } })
      });
      if (res.ok) {
        onNotify("✅ تم إرسال أمر الالتقاط لخليفة", "ok");
        setTimeout(onChanged, 2000);
      } else {
        onNotify("❌ فشل في إرسال أمر الالتقاط", "err");
      }
    } catch (e) {
      onNotify("❌ خطأ في الاتصال", "err");
    }
  };

  const handleProcessMessage = async (message: InboxItem) => {
    try {
      onNotify(`⚙️ جاري معالجة الرسالة ${message.id.slice(0,8)}...`, "ok");
      const res = await fetch("/api/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inboxId: message.id })
      });
      if (res.ok) {
        onNotify("✅ تمت المعالجة، جاري التحقق من النتائج", "ok");
        setTimeout(onChanged, 3000);
      } else {
        onNotify("❌ فشل في المعالجة", "err");
      }
    } catch (e) {
      onNotify("❌ خطأ في الاتصال", "err");
    }
  };

  const handleInject = async (order: Order) => {
    try {
      onNotify(`💉 جاري حقن الطلب ${order.erpOrderId || order.serial || order.id.slice(0,8)} في ERP...`, "ok");
      const res = await fetch("/api/inject", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id })
      });
      if (res.ok) {
        onNotify("✅ تم الحقن بنجاح في ERP", "ok");
        onChanged();
      } else {
        onNotify("❌ فشل في الحقن", "err");
      }
    } catch (e) {
      onNotify("❌ خطأ في الاتصال", "err");
    }
  };

  const handlePreview = (order: Order) => {
    setSelectedOrder(order);
    setShowPreview(true);
  };

  const tabs = [
    { id: "orders" as const, label: `📋 الطلبات (${orders.length})`, icon: "📋" },
    { id: "messages" as const, label: `💬 رسائل السلطان (${sultanMessages.length})`, icon: "💬" },
    { id: "capture" as const, label: `📥 الالتقاط (${captureStats.capturedToday} اليوم)`, icon: "📥" },
    { id: "memories" as const, label: `🧠 الذاكرة`, icon: "🧠" },
  ];

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "injected": return { variant: "success" as const, label: "✅ محقون" };
      case "needs_review": return { variant: "warning" as const, label: "👁️ مراجعة" };
      case "injecting": return { variant: "primary" as const, label: "⚙️ حقن" };
      case "approved": return { variant: "primary" as const, label: "✅ معتمد" };
      default: return { variant: "default" as const, label: "📝 مسودة" };
    }
  };

  const getMessageStatusBadge = (status: string) => {
    switch (status) {
      case "new": return { variant: "warning" as const, label: "🆕 جديد" };
      case "processed": return { variant: "success" as const, label: "✅ معالج" };
      default: return { variant: "default" as const, label: status };
    }
  };

  return (
    <div className="flex flex-col gap-4 h-full min-h-[700px] overflow-auto">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-bg-secondary/50 backdrop-blur border border-border-primary/50 rounded-xl">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-gradient-to-br from-brand-primary to-green-500">
            <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          </div>
          <div>
            <h1 className="font-black text-lg text-fg-primary">خليفة - SMI Operations</h1>
            <p className="text-[11px] text-fg-tertiary">تنفيذ الأوامر • حقن ERP • إدارة الذاكرة</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="primary" className="text-[10px]">المحطة النشطة</Badge>
        </div>
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="p-4 text-center hover:shadow-lg transition-shadow">
          <div className="flex items-center justify-center gap-1 mb-1 text-cyan-400">
            <Led tone="cyan" />
            <span className="text-lg">📥</span>
          </div>
          <p className="font-black text-2xl text-cyan-400">{captureStats.capturedToday}</p>
          <p className="text-[11px] text-fg-tertiary">ملتقط اليوم</p>
        </Card>
        <Card className="p-4 text-center hover:shadow-lg transition-shadow">
          <div className="flex items-center justify-center gap-1 mb-1 text-amber-400">
            <Led tone="amber" />
            <span className="text-lg">⚙️</span>
          </div>
          <p className="font-black text-2xl text-amber-400">{captureStats.processedToday}</p>
          <p className="text-[11px] text-fg-tertiary">معالج اليوم</p>
        </Card>
        <Card className="p-4 text-center hover:shadow-lg transition-shadow">
          <div className="flex items-center justify-center gap-1 mb-1 text-green-400">
            <Led tone="green" />
            <span className="text-lg">🤖</span>
          </div>
          <p className="font-black text-2xl text-green-400">{captureStats.autoInjected}</p>
          <p className="text-[11px] text-fg-tertiary">محقون تلقائي</p>
        </Card>
        <Card className="p-4 text-center hover:shadow-lg transition-shadow">
          <div className="flex items-center justify-center gap-1 mb-1 text-rose-400">
            <Led tone="amber" />
            <span className="text-lg">👁️</span>
          </div>
          <p className="font-black text-2xl text-rose-400">{captureStats.pendingReview}</p>
          <p className="text-[11px] text-fg-tertiary">بانتظار مراجعة</p>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-border-primary/50 pb-1 overflow-x-auto">
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`whitespace-nowrap px-4 py-2 text-[11px] font-medium rounded-lg transition-all ${
              activeTab === tab.id
                ? "bg-brand-primary/10 text-brand-primary border border-brand-primary/30 shadow-glow-cyan/10"
                : "text-fg-tertiary hover:text-fg-primary hover:bg-bg-secondary"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="flex-1 min-h-0">
        {activeTab === "orders" && (
          <div className="space-y-3">
            {orders.length === 0 ? (
              <Card className="p-8 text-center">
                <div className="text-4xl mb-2">📋</div>
                <div className="text-fg-tertiary">لا توجد طلبات نشطة</div>
                <div className="text-[11px] text-fg-tertiary/60 mt-1">الطلبات المحقونة تلقائياً لا تظهر هنا</div>
              </Card>
            ) : (
              <div className="space-y-2">
                {orders.map(order => {
                  const badge = getStatusBadge(order.status);
                  return (
                    <Card 
                      key={order.id} 
                      className="p-3 hover:shadow-lg transition-all cursor-pointer border-l-2 border-transparent hover:border-l-brand-primary"
                      onClick={() => handlePreview(order)}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <span className="font-black text-sm text-brand-primary">{order.erpOrderId || order.serial || order.id.slice(0,8)}</span>
                            <Badge variant={badge.variant} className="text-[9px]">{badge.label}</Badge>
                            {order.autoApprove && <Badge variant="success" className="text-[9px]">🤖 تلقائي</Badge>}
                            {order.confidence !== undefined && <Badge variant="default" className="text-[9px] border border-border-primary/50">🎯 {Math.round(order.confidence * 100)}%</Badge>}
                          </div>
                          <div className="flex flex-wrap gap-3 text-[11px] text-fg-tertiary">
                            <span>🏷️ {order.brand || "غير محدد"}</span>
                            <span>📦 {order.deviceType || "غير محدد"}</span>
                            <span>🔧 {order.model || "غير محدد"}</span>
                            <span>🔢 {order.serial || "غير محدد"}</span>
                          </div>
                          {order.maintenanceResult && (
                            <div className="mt-1 text-[10px] text-green-400/80 font-mono bg-green-500/5 px-2 py-1 rounded">
                              نتيجة الصيانة: {order.maintenanceResult.serialNumber} | {order.maintenanceResult.brand} | {order.maintenanceResult.model}
                            </div>
                          )}
                        </div>
                        <div className="flex flex-col gap-1 ml-3">
                          {order.status === "needs_review" && (
                            <>
                              <Button 
                                variant="success" 
                                size="xs" 
                                onClick={(e) => { e.stopPropagation(); handleInject(order); }}
                                className="w-full"
                              >
                                💉 حقن ERP
                              </Button>
                              <Button 
                                variant="outline" 
                                size="xs" 
                                onClick={(e) => { e.stopPropagation(); handlePreview(order); }}
                                className="w-full"
                              >
                                👁️ معاينة
                              </Button>
                            </>
                          )}
                          {order.status === "injecting" && (
                            <Badge variant="primary" className="text-[9px] w-full text-center">⏳ جاري الحقن...</Badge>
                          )}
                          {order.status === "injected" && !order.autoApprove && (
                            <Badge variant="success" className="text-[9px] w-full text-center">✅ محقون يدوياً</Badge>
                          )}
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}

            {/* Auto-injected orders collapsible */}
            {injectedOrders.length > 0 && (
              <Card className="border-green-500/30">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <span className="text-green-400">🤖</span>
                    محقونة تلقائياً ({injectedOrders.length}) - ثقة ≥ 90%
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="divide-y divide-border-primary/50 max-h-[200px] overflow-y-auto">
                    {injectedOrders.slice(0, 10).map(order => (
                      <div key={order.id} className="p-3 hover:bg-bg-secondary transition-colors text-[11px]">
                        <div className="font-bold text-green-400 truncate">{order.erpOrderId || order.serial || order.id.slice(0,8)}</div>
                        <div className="text-fg-tertiary">{order.brand} - {order.deviceType}</div>
                        <div className="text-green-400/80">🎯 {Math.round((order.confidence || 0) * 100)}% | 💉 {formatArabicDate(order.updatedAt)}</div>
                      </div>
                    ))}
                    {injectedOrders.length > 10 && (
                      <div className="p-3 text-center text-[10px] text-fg-tertiary border-t">
                        و {injectedOrders.length - 10} طلبات أخرى...
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        )}

        {activeTab === "messages" && (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <Button variant="success" onClick={handleCapture} className="flex-1 gap-2">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
                <span>التقاط رسائل جديدة من Messenger</span>
              </Button>
              <Card className="p-2 text-center min-w-[100px]">
                <p className="font-black text-xl text-amber-400">{newMessages.length}</p>
                <p className="text-[10px] text-fg-tertiary">جديد</p>
              </Card>
            </div>
            
            {sultanMessages.length === 0 ? (
              <Card className="p-8 text-center">
                <div className="text-4xl mb-2">💬</div>
                <div className="text-fg-tertiary">لا توجد رسائل من السلطان</div>
                <div className="text-[11px] text-fg-tertiary/60 mt-1">اضغط "التقاط رسائل جديدة" للبحث عن رسائل CAS</div>
              </Card>
            ) : (
              <div className="space-y-2">
                {sultanMessages.map(msg => {
                  const badge = getMessageStatusBadge(msg.status);
                  return (
                    <Card key={msg.id} className="p-3 hover:shadow-lg transition-all">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <span className="font-bold text-[11px] text-amber-400">#{msg.id.slice(0,8)}</span>
                            <Badge variant={badge.variant} className="text-[9px]">{badge.label}</Badge>
                            {msg.attachments && msg.attachments.length > 0 && (
                              <Badge variant="primary" className="text-[9px]">🖼️ {msg.attachments.length} صورة</Badge>
                            )}
                            {msg.structured && msg.structured.length > 0 && (
                              <Badge variant="primary" className="text-[9px]">🔍 مُحلل</Badge>
                            )}
                          </div>
                          <div className="text-[11px] text-fg-tertiary line-clamp-2 font-mono bg-bg-tertiary p-2 rounded border border-border-primary/50">
                            {msg.rawText?.slice(0, 300) || "لا يوجد نص"}
                          </div>
                          <div className="mt-1 text-[10px] text-fg-tertiary/70 flex gap-3 flex-wrap">
                            <span>🕐 {formatArabicDate(msg.createdAt)}</span>
                            {msg.structured && msg.structured[0] && (
                              <>
                                <span>📋 CAS: {msg.structured[0].casNumber || "غير معروف"}</span>
                                <span>🔢 S/N: {msg.structured[0].sapNumber || "غير معروف"}</span>
                              </>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-col gap-1 ml-3">
                          {msg.status === "new" && (
                            <Button 
                              variant="primary" 
                              size="xs" 
                              onClick={() => handleProcessMessage(msg)}
                              className="w-full"
                            >
                              ⚙️ معالجة
                            </Button>
                          )}
                          {msg.status === "processed" && (
                            <Badge variant="success" className="text-[9px] w-full text-center">✅ تم</Badge>
                          )}
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === "capture" && (
          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-green-500/10 text-green-400">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                  </div>
                  <CardTitle className="text-base">إعدادات الالتقاط التلقائي</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-3 rounded-lg border border-border-primary/50 bg-bg-secondary/50">
                    <label className="text-[10px] text-fg-tertiary block mb-1">الفاصل الزمني</label>
                    <select className="w-full px-3 py-2 text-[11px] rounded-lg border border-border-primary bg-bg-primary text-fg-primary focus:ring-2 focus:ring-brand-primary/20 focus:border-brand-primary">
                      <option value="10">كل 10 دقائق</option>
                      <option value="20" selected>كل 20 دقيقة</option>
                      <option value="30">كل 30 دقيقة</option>
                    </select>
                  </div>
                  <div className="p-3 rounded-lg border border-border-primary/50 bg-bg-secondary/50">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" className="w-4 h-4 accent-brand-primary" defaultChecked />
                      <span className="text-[11px] text-fg-primary">تفعيل الالتقاط التلقائي</span>
                    </label>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button variant="success" className="flex-1 gap-2" onClick={handleCapture}>
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
                    <span>التقاط الآن</span>
                  </Button>
                  <Button variant="outline" className="flex-1 gap-2 border-amber-500/30 text-amber-400 hover:bg-amber-500/5">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                    <span>إعادة معالجة الفاشلة</span>
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-brand-primary/10 text-brand-primary">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                    </svg>
                  </div>
                  <CardTitle className="text-base">إحصائيات الالتقاط</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <div className="grid grid-cols-2 gap-0 p-4">
                  <div className="text-center p-2 border-r border-b border-border-primary/50">
                    <p className="font-black text-2xl text-cyan-400">{captureStats.capturedToday}</p>
                    <p className="text-[10px] text-fg-tertiary">الالتقاط اليوم</p>
                  </div>
                  <div className="text-center p-2 border-b border-border-primary/50">
                    <p className="font-black text-2xl text-amber-400">{captureStats.processedToday}</p>
                    <p className="text-[10px] text-fg-tertiary">المعالج اليوم</p>
                  </div>
                  <div className="text-center p-2 border-r border-border-primary/50">
                    <p className="font-black text-2xl text-green-400">{captureStats.autoInjected}</p>
                    <p className="text-[10px] text-fg-tertiary">الحقن التلقائي</p>
                  </div>
                  <div className="text-center p-2">
                    <p className="font-black text-2xl text-rose-400">{captureStats.pendingReview}</p>
                    <p className="text-[10px] text-fg-tertiary">بانتظار مراجعة</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-rose-500/10 text-rose-400">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                  </div>
                  <CardTitle className="text-base">أدوات المطور</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <div className="divide-y divide-border-primary/50">
                  <Button variant="ghost" className="w-full justify-start px-4 py-3 gap-2 text-[11px] hover:bg-bg-secondary" onClick={() => onNotify("🔍 فتح DevTools للextension", "ok")}>
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                    <span>فحص Extension Console</span>
                  </Button>
                  <Button variant="ghost" className="w-full justify-start px-4 py-3 gap-2 text-[11px] hover:bg-bg-secondary" onClick={() => onNotify("📋 نسخ آخر 50 رسالة ملتقطة", "ok")}>
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 012-2h2a2 2 0 012 2v0M8 5a2 2 0 002 2h2a2 2 0 002-2v0" /></svg>
                    <span>تصدير رسائل ملتقطة</span>
                  </Button>
                  <Button variant="ghost" className="w-full justify-start px-4 py-3 gap-2 text-[11px] hover:bg-bg-secondary text-rose-400" onClick={() => onNotify("🗑️ مسح ذاكرة الالتقاط (seenHashes)", "ok")}>
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                    <span>مسح ذاكرة التكرار</span>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {activeTab === "memories" && (
          <div className="space-y-3">
            <Card className="p-8 text-center">
              <div className="text-4xl mb-2">🧠</div>
              <div className="text-fg-tertiary">ذاكرة النظام</div>
              <div className="text-[11px] text-fg-tertiary/60 mt-1">الذكريات تُدار عبر API منفصل وتُضاف تلقائياً عند الحقن الناجح</div>
              <Button variant="outline" className="mt-4 w-fit mx-auto gap-2 border-brand-primary/30 text-brand-primary hover:bg-brand-primary/5" onClick={() => window.open("/api/memories?agentId=sultan", "_blank")}>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" /></svg>
                <span>عرض الذكريات عبر API</span>
              </Button>
            </Card>
          </div>
        )}

        {/* Order Preview Modal */}
        {showPreview && selectedOrder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setShowPreview(false)}>
            <Card className="w-full max-w-2xl max-h-[85vh] overflow-auto" onClick={e => e.stopPropagation()}>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base flex items-center gap-2">
                    <span className="text-brand-primary">👁️</span>
                    معاينة قبل الحقن في ERP
                  </CardTitle>
                  <Button variant="ghost" size="sm" onClick={() => setShowPreview(false)}>
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-3 p-3 rounded-lg bg-bg-secondary border border-border-primary/50">
                  <div><span className="text-fg-tertiary text-[11px] block mb-0.5">رقم الطلب (CAS):</span> <span className="font-bold text-brand-primary">{selectedOrder.erpOrderId || selectedOrder.serial || selectedOrder.id.slice(0,8)}</span></div>
                  <div><span className="text-fg-tertiary text-[11px] block mb-0.5">الحالة:</span> <span className="font-bold">{selectedOrder.status}</span></div>
                  <div><span className="text-fg-tertiary text-[11px] block mb-0.5">الماركة:</span> <span className="font-bold">{selectedOrder.brand || "غير محدد"}</span></div>
                  <div><span className="text-fg-tertiary text-[11px] block mb-0.5">نوع المنتج:</span> <span className="font-bold">{selectedOrder.deviceType || "غير محدد"}</span></div>
                  <div><span className="text-fg-tertiary text-[11px] block mb-0.5">الموديل:</span> <span className="font-bold">{selectedOrder.model || "غير محدد"}</span></div>
                  <div><span className="text-fg-tertiary text-[11px] block mb-0.5">الرقم التسلسلي:</span> <span className="font-bold font-mono">{selectedOrder.serial || "غير محدد"}</span></div>
                  <div><span className="text-fg-tertiary text-[11px] block mb-0.5">تاريخ الإنتاج:</span> <span className="font-bold">{selectedOrder.productionDate || "غير محدد"}</span></div>
                  <div><span className="text-fg-tertiary text-[11px] block mb-0.5">العميل:</span> <span className="font-bold">{selectedOrder.customerName || "غير محدد"}</span></div>
                  <div className="col-span-2"><span className="text-fg-tertiary text-[11px] block mb-0.5">العنوان:</span> <span className="font-bold">{selectedOrder.address || "غير محدد"}</span></div>
                  <div className="col-span-2"><span className="text-fg-tertiary text-[11px] block mb-0.5">الشكوى:</span> <span className="font-bold">{selectedOrder.complaint || "غير محددة"}</span></div>
                  <div className="col-span-2"><span className="text-fg-tertiary text-[11px] block mb-0.5">الفني:</span> <span className="font-bold">{selectedOrder.technician || "غير محدد"}</span></div>
                  <div className="col-span-2"><span className="text-fg-tertiary text-[11px] block mb-0.5">القطع:</span> <span className="font-bold">{selectedOrder.parts || "لا توجد"}</span></div>
                </div>
                
                {selectedOrder.maintenanceResult && (
                  <Card className="border-green-500/30">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm flex items-center gap-2 text-green-400">
                        <span>🔧</span>
                        نتيجة مساعد الصيانة
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="grid grid-cols-2 gap-3 p-0 pt-4">
                      <div className="p-3"><span className="text-fg-tertiary text-[10px] block mb-0.5">الرقم التسلسلي:</span> <span className="font-bold text-green-400">{selectedOrder.maintenanceResult.serialNumber}</span></div>
                      <div className="p-3"><span className="text-fg-tertiary text-[10px] block mb-0.5">الماركة:</span> <span className="font-bold text-green-400">{selectedOrder.maintenanceResult.brand}</span></div>
                      <div className="p-3"><span className="text-fg-tertiary text-[10px] block mb-0.5">الموديل:</span> <span className="font-bold text-green-400">{selectedOrder.maintenanceResult.model}</span></div>
                      <div className="p-3"><span className="text-fg-tertiary text-[10px] block mb-0.5">الثقة:</span> <span className="font-bold text-green-400">{Math.round((selectedOrder.maintenanceResult.confidence || 0) * 100)}%</span></div>
                    </CardContent>
                  </Card>
                )}
                
                <div className="flex gap-2 justify-end pt-2 border-t border-border-primary/50">
                  <Button variant="ghost" onClick={() => setShowPreview(false)}>إغلاق</Button>
                  {selectedOrder.status === "needs_review" && (
                    <Button variant="success" onClick={() => { handleInject(selectedOrder); setShowPreview(false); }} className="gap-2">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                      <span>تأكيد الحقن في ERP</span>
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}