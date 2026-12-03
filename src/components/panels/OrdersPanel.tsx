"use client";

import { useMemo, useState } from "react";
import { api } from "@/lib/client/api";
import {
  Chip,
  EmptyState,
  Panel,
  statusLabel,
  statusTone,
} from "@/components/ui/Pixel";
import type { Approval, Order } from "@/lib/types";

const FIELDS: Array<{ key: keyof Order; label: string; wide?: boolean }> = [
  { key: "erpOrderId", label: "رقم البلاغ (CAS)" },
  { key: "customerName", label: "اسم العميل" },
  { key: "phone", label: "الهاتف" },
  { key: "address", label: "العنوان", wide: true },
  { key: "deviceType", label: "الجهاز" },
  { key: "brand", label: "الماركة" },
  { key: "model", label: "الموديل" },
  { key: "serial", label: "السيريال" },
  { key: "serial2", label: "سيريال 2" },
  { key: "productionDate", label: "تاريخ الإنتاج" },
  { key: "warrantyStatus", label: "الضمان" },
  { key: "technician", label: "الفني" },
  { key: "parts", label: "قطع الغيار", wide: true },
  { key: "complaint", label: "وصف العطل", wide: true },
];

const APPROVAL_TYPE: Record<string, string> = {
  order_review: "مراجعة طلب",
  erp_injection: "حقن ERP",
  status_change: "تغيير حالة",
  cost: "تكلفة",
  external_message: "رسالة خارجية",
};

function confidenceTone(value: number) {
  if (value >= 0.85) return "bg-neon-green";
  if (value >= 0.6) return "bg-neon-amber";
  return "bg-neon-rose";
}

function OrderCard({
  order,
  active,
  onClick,
}: {
  order: Order;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full border-b border-ink-800 px-2.5 py-2 text-right transition ${
        active ? "bg-ink-850" : "hover:bg-ink-850/60"
      }`}
    >
      <div className="flex items-center gap-1.5">
        <span className="rounded border border-neon-cyan/40 bg-neon-cyan/10 px-1.5 py-0.5 font-pixel text-[8px] text-neon-cyan">
          {order.erpOrderId ?? "NO-CAS"}
        </span>
        <Chip tone={statusTone(order.status)}>{statusLabel(order.status)}</Chip>
        <span className="mr-auto text-[9px] font-bold text-ink-500">
          {Math.round(order.confidence * 100)}%
        </span>
      </div>
      <div className="mt-1 flex items-baseline gap-1">
        <span className="truncate text-[11px] font-extrabold text-ink-100">
          {order.customerName ?? "بدون اسم"}
        </span>
        <span className="truncate text-[9px] text-ink-400">
          {[order.deviceType, order.brand, order.model].filter(Boolean).join(" · ") || "جهاز غير محدد"}
        </span>
      </div>
      <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-ink-800">
        <div
          className={`h-full ${confidenceTone(order.confidence)}`}
          style={{ width: `${Math.round(order.confidence * 100)}%` }}
        />
      </div>
      {order.missingFields.length || order.conflicts.length ? (
        <div className="mt-1 flex flex-wrap gap-1">
          {order.conflicts.length ? (
            <span className="text-[8px] font-bold text-neon-rose">⚠ {order.conflicts.length} تعارض</span>
          ) : null}
          {order.missingFields.length ? (
            <span className="text-[8px] font-bold text-neon-amber">
              ◌ {order.missingFields.length} ناقص
            </span>
          ) : null}
        </div>
      ) : null}
    </button>
  );
}

function OrderInspector({
  order,
  onChanged,
  onNotify,
}: {
  order: Order;
  onChanged: () => Promise<void> | void;
  onNotify: (text: string, tone?: "ok" | "err") => void;
}) {
  const [busy, setBusy] = useState(false);
  const [showPayload, setShowPayload] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [autoApprove, setAutoApprove] = useState(order.autoApprove);

  async function inject() {
    setBusy(true);
    try {
      const result = await api.inject(order.id);
      if (result.error) onNotify(result.error, "err");
      else onNotify(`تم تجهيز مهمة الحقن ${result.jobId ?? ""}`, "ok");
      await onChanged();
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error), "err");
    } finally {
      setBusy(false);
    }
  }

  async function toggleAutoApprove() {
    const newValue = !autoApprove;
    setAutoApprove(newValue);
    try {
      await api.updateOrder(order.id, { autoApprove: newValue });
      onNotify(newValue ? "تم تفعيل الموافقة التلقائية" : "تم إلغاء الموافقة التلقائية", "ok");
      await onChanged();
    } catch (error) {
      setAutoApprove(autoApprove);
      onNotify(error instanceof Error ? error.message : String(error), "err");
    }
  }

  async function previewData() {
    setShowPreview(true);
  }

  const canInject = order.status === "approved" || order.status === "injecting";
  const canAutoApprove = order.status === "needs_review" || order.status === "draft";

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b-2 border-ink-700 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded border border-neon-cyan/40 bg-neon-cyan/10 px-1.5 py-0.5 font-pixel text-[8px] text-neon-cyan">
            {order.erpOrderId ?? "NO-CAS"}
          </span>
          <Chip tone={statusTone(order.status)}>{statusLabel(order.status)}</Chip>
          <Chip tone={order.confidence >= 0.85 ? "green" : order.confidence >= 0.6 ? "amber" : "rose"}>
            ثقة {Math.round(order.confidence * 100)}%
          </Chip>
          {order.maintenanceResult ? <Chip tone="violet">تحليل صيانة ✓</Chip> : null}
          {order.autoApprove ? <Chip tone="green">تصريح الحقن ✓</Chip> : null}
        </div>
        <h3 className="mt-1 text-sm font-black text-ink-100">
          {order.customerName ?? "بدون اسم"}
        </h3>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        <dl className="grid grid-cols-2 gap-1.5">
          {FIELDS.map((field) => {
            const value = order[field.key];
            const text =
              typeof value === "string" && value.trim()
                ? value
                : typeof value === "number"
                  ? String(value)
                  : null;
            return (
              <div
                key={field.key}
                className={`rounded-md border border-ink-800 bg-ink-950/50 px-2 py-1 ${
                  field.wide ? "col-span-2" : ""
                }`}
              >
                <dt className="text-[8px] font-bold text-ink-500">{field.label}</dt>
                <dd
                  className={`mt-0.5 break-words text-[10px] font-bold leading-4 ${
                    text ? "text-ink-200" : "text-neon-amber"
                  }`}
                  dir="auto"
                >
                  {text ?? "MISSING"}
                </dd>
              </div>
            );
          })}
        </dl>

        {order.conflicts.length > 0 ? (
          <div className="mt-2 rounded-md border border-neon-rose/40 bg-neon-rose/10 px-2 py-1.5">
            <div className="text-[9px] font-black text-neon-rose">تعارضات</div>
            <ul className="mt-1 space-y-0.5">
              {order.conflicts.map((conflict) => (
                <li key={conflict} className="text-[9px] leading-4 text-ink-200">
                  • {conflict}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {order.missingFields.length > 0 ? (
          <div className="mt-2 rounded-md border border-neon-amber/40 bg-neon-amber/10 px-2 py-1.5">
            <div className="text-[9px] font-black text-neon-amber">نواقص</div>
            <p className="mt-1 text-[9px] leading-4 text-ink-200">
              {order.missingFields.join(" · ")}
            </p>
          </div>
        ) : null}

        {order.maintenanceResult ? (
          <div className="mt-2 rounded-md border border-neon-violet/40 bg-neon-violet/10 px-2 py-1.5">
            <div className="text-[9px] font-black text-neon-violet">نتيجة تطبيق الصيانة</div>
            <dl className="mt-1 grid grid-cols-2 gap-1 text-[9px] leading-4 text-ink-200">
              <dt className="text-ink-500">السيريال:</dt>
              <dd>{order.maintenanceResult.serialNumber ?? "—"}</dd>
              <dt className="text-ink-500">الماركة:</dt>
              <dd>{order.maintenanceResult.brand ?? "—"}</dd>
              <dt className="text-ink-500">الموديل:</dt>
              <dd>{order.maintenanceResult.model ?? "—"}</dd>
              <dt className="text-ink-500">تاريخ الإنتاج:</dt>
              <dd>{order.maintenanceResult.productionDate ?? "—"}</dd>
              <dt className="text-ink-500">الضمان:</dt>
              <dd>{order.maintenanceResult.warrantyStatus ?? "—"}</dd>
              <dt className="text-ink-500">الثقة:</dt>
              <dd>{order.maintenanceResult.confidence ? `${Math.round(order.maintenanceResult.confidence * 100)}%` : "—"}</dd>
            </dl>
          </div>
        ) : null}

        {order.injectionResult ? (
          <div className="mt-2 rounded-md border border-ink-700 bg-ink-950/60 px-2 py-1.5">
            <div className="text-[9px] font-black text-ink-300">نتيجة الحقن</div>
            <p className="mt-1 break-all text-[9px] leading-4 text-ink-400">
              {JSON.stringify(order.injectionResult).slice(0, 260)}
            </p>
          </div>
        ) : null}

        {order.erpPayload ? (
          <div className="mt-2">
            <button
              type="button"
              className="text-[9px] font-bold text-neon-cyan hover:underline"
              onClick={() => setShowPayload((prev) => !prev)}
            >
              {showPayload ? "إخفاء" : "عرض"} ERP Payload
            </button>
            {showPayload ? (
              <pre className="mt-1 max-h-40 overflow-auto rounded-md border border-ink-700 bg-ink-950 p-2 text-[9px] leading-4 text-ink-300">
                {JSON.stringify(order.erpPayload, null, 2)}
              </pre>
            ) : null}
          </div>
        ) : null}

        {/* Show Before Inject Preview */}
        {showPreview && order.erpPayload && (
          <div className="mt-2 rounded-md border border-neon-cyan/40 bg-neon-cyan/10 px-2 py-1.5">
            <div className="flex items-center justify-between">
              <div className="text-[9px] font-black text-neon-cyan">عرض قبل الحقن (Preview)</div>
              <button
                type="button"
                className="text-[9px] font-bold text-ink-500 hover:text-ink-200"
                onClick={() => setShowPreview(false)}
              >
                إغلاق
              </button>
            </div>
            <pre className="mt-1 max-h-40 overflow-auto rounded-md border border-ink-700 bg-ink-950 p-2 text-[8px] leading-4 text-ink-300">
              {JSON.stringify(order.erpPayload, null, 2)}
            </pre>
          </div>
        )}
      </div>

      <div className="border-t-2 border-ink-700 p-2 space-y-1.5">
        {/* Auto-approve toggle */}
        {canAutoApprove && (
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={autoApprove}
              onChange={toggleAutoApprove}
              className="w-4 h-4 accent-neon-cyan"
            />
            <span className="text-[10px] font-bold text-ink-200">
              تصريح الحقن التلقائي (إذا ثقة تطبيق الصيانة ≥ 90%)
            </span>
          </label>
        )}

        {/* Show before inject button */}
        {order.erpPayload && (
          <button
            type="button"
            className="pixel-btn pixel-btn-secondary w-full !py-2 text-[9px]"
            onClick={previewData}
            disabled={busy}
          >
            👁 عرض/مراجعة البيانات قبل الحقن
          </button>
        )}

        <button
          type="button"
          className="pixel-btn pixel-btn-primary w-full !py-2"
          onClick={inject}
          disabled={busy || !canInject}
          title={canInject ? "" : "الطلب لازم يكون معتمدًا"}
        >
          {busy
            ? "جارٍ التجهيز..."
            : order.status === "injecting"
              ? "إعادة محاولة الحقن"
              : canInject
                ? "حقن في ERP عبر الإضافة"
                : "بانتظار الاعتماد"}
        </button>
        {!canInject ? (
          <p className="mt-1 text-center text-[9px] text-ink-500">
            اعتمد الطلب من تبويب الموافقات أولًا.
          </p>
        ) : null}
      </div>
    </div>
  );
}

function ApprovalCard({
  approval,
  orders,
  onDecide,
  busy,
}: {
  approval: Approval;
  orders: Order[];
  onDecide: (decision: "approved" | "rejected") => void;
  busy: boolean;
}) {
  const order = orders.find((o) => o.id === approval.orderId);
  const reason = String(approval.payload.reason ?? "");

  return (
    <li className="border-b border-ink-800 px-2.5 py-2">
      <div className="flex items-center gap-1.5">
        <Chip tone={approval.risk === "high" || approval.risk === "critical" ? "rose" : "amber"}>
          {APPROVAL_TYPE[approval.type] ?? approval.type}
        </Chip>
        <Chip tone={statusTone(approval.status)}>{statusLabel(approval.status)}</Chip>
        <span className="mr-auto text-[8px] font-bold text-ink-500">{approval.risk}</span>
      </div>
      <p className="mt-1 text-[10px] font-bold leading-5 text-ink-200">
        {order ? `${order.customerName ?? "بدون اسم"} — ${order.erpOrderId ?? "NO-CAS"}` : reason}
      </p>
      {reason ? <p className="text-[9px] leading-4 text-ink-400">{reason}</p> : null}
      {order ? (
        <p className="mt-0.5 text-[9px] text-ink-500">
          {[order.deviceType, order.brand, order.model, order.serial].filter(Boolean).join(" · ")}
        </p>
      ) : null}
      {approval.status === "pending" ? (
        <div className="mt-1.5 flex gap-1.5">
          <button
            type="button"
            className="pixel-btn pixel-btn-primary flex-1 !py-1 !text-[9px]"
            onClick={() => onDecide("approved")}
            disabled={busy}
          >
            اعتماد
          </button>
          <button
            type="button"
            className="pixel-btn pixel-btn-danger flex-1 !py-1 !text-[9px]"
            onClick={() => onDecide("rejected")}
            disabled={busy}
          >
            رفض
          </button>
        </div>
      ) : null}
    </li>
  );
}

export function OrdersPanel({
  orders,
  approvals,
  onChanged,
  onNotify,
}: {
  orders: Order[];
  approvals: Approval[];
  onChanged: () => Promise<void> | void;
  onNotify: (text: string, tone?: "ok" | "err") => void;
}) {
  const [tab, setTab] = useState<"orders" | "approvals">("orders");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busyApproval, setBusyApproval] = useState<string | null>(null);

  const pending = approvals.filter((a) => a.status === "pending");
  const selected = useMemo(
    () => orders.find((o) => o.id === selectedId) ?? orders[0] ?? null,
    [orders, selectedId],
  );

  async function decide(approvalId: string, decision: "approved" | "rejected") {
    setBusyApproval(approvalId);
    try {
      await api.approve(approvalId, decision);
      onNotify(decision === "approved" ? "تم الاعتماد" : "تم الرفض", "ok");
      await onChanged();
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error), "err");
    } finally {
      setBusyApproval(null);
    }
  }

  return (
    <Panel
      title="خط الطلبات"
      subtitle={`${orders.length} طلب · ${pending.length} موافقة معلقة`}
      icon="🧾"
      actions={
        <div className="flex rounded-md border border-ink-700 bg-ink-950 p-0.5">
          <button
            type="button"
            onClick={() => setTab("orders")}
            className={`rounded px-2 py-0.5 text-[9px] font-bold ${
              tab === "orders" ? "bg-ink-700 text-ink-100" : "text-ink-400"
            }`}
          >
            الطلبات
          </button>
          <button
            type="button"
            onClick={() => setTab("approvals")}
            className={`rounded px-2 py-0.5 text-[9px] font-bold ${
              tab === "approvals" ? "bg-ink-700 text-ink-100" : "text-ink-400"
            }`}
          >
            الموافقات {pending.length ? `(${pending.length})` : ""}
          </button>
        </div>
      }
      bodyClassName="min-h-0"
    >
      {tab === "orders" ? (
        orders.length === 0 ? (
          <EmptyState
            icon="🧾"
            title="لا توجد طلبات بعد"
            hint="أضف رسائل في الـ Inbox ثم اضغط «استخراج الطلبات»."
          />
        ) : (
          <div className="grid h-full min-h-0 overflow-y-auto md:overflow-hidden md:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)]">
            <ul className="border-l-0 md:min-h-0 md:overflow-y-auto md:border-l-2 md:border-ink-700">
              {orders.map((order) => (
                <li key={order.id}>
                  <OrderCard
                    order={order}
                    active={selected?.id === order.id}
                    onClick={() => setSelectedId(order.id)}
                  />
                </li>
              ))}
            </ul>
            <div className="min-h-[430px] border-t-2 border-ink-700 md:min-h-0 md:overflow-hidden md:border-t-0">
              {selected ? (
                <OrderInspector order={selected} onChanged={onChanged} onNotify={onNotify} />
              ) : (
                <EmptyState title="اختر طلبًا" />
              )}
            </div>
          </div>
        )
      ) : (
        <div className="h-full overflow-y-auto">
          {pending.length === 0 ? (
            <EmptyState
              icon="✅"
              title="لا توجد موافقات معلقة"
              hint="كل الطلبات إما معتمدة أو تم حسمها."
            />
          ) : (
            <ul>
              {pending.map((approval) => (
                <ApprovalCard
                  key={approval.id}
                  approval={approval}
                  orders={orders}
                  onDecide={(decision) => decide(approval.id, decision)}
                  busy={busyApproval === approval.id}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </Panel>
  );
}
