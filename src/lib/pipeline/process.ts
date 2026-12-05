import {
  addAudit,
  addMemory,
  addMessage,
  createApproval,
  createOrder,
  getApprovals,
  getBridgeJobs,
  getInboxItem,
  getInboxItems,
  getOrder,
  getOrders,
  getStats,
  updateAgent,
  updateInboxItem,
  updateOrder,
} from "@/db";
import { nowIso, db } from "@/db";
import { auditLogV2, bridgeJobsV2, ordersV2 } from "@/db/schema";
import { eq } from "drizzle-orm";
import { generateId } from "@/lib/utils";
import { OPS_AGENT_ID, SULTAN_AGENT_ID } from "../agents/personas";
import { callLLM } from "../llm";
import {
  buildErpPayload,
  detectConflicts,
  extractOrders,
  scoreOrder,
  type ParsedOrder,
} from "./extract";
import type { MaintenanceResult, Order, AttachmentRef } from "../types";
import { consumeCapabilityGrant, withCapabilityGrant } from "@/lib/auth/capabilities";

function safeJson(value: unknown): unknown {
  if (value == null) return null;
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function threshold(): number {
  const raw = Number(process.env.AUTO_APPROVE_CONFIDENCE ?? "0.85");
  return Number.isFinite(raw) ? raw : 0.85;
}

function missingCritical(missing: string[]): boolean {
  return missing.some((m) =>
    ["اسم العميل", "رقم الهاتف", "وصف العطل"].includes(m),
  );
}

async function hasPendingApproval(orderId: string): Promise<boolean> {
  const approvals = await getApprovals("pending");
  return approvals.some((a) => a.orderId === orderId);
}

async function ensureReviewApproval(order: Order, reason: string): Promise<void> {
  if (await hasPendingApproval(order.id)) return;
  await createApproval({
    type: "order_review",
    orderId: order.id,
    agentId: SULTAN_AGENT_ID,
    risk: order.conflicts.length ? "high" : "medium",
    payload: {
      reason,
      customerName: order.customerName,
      phone: order.phone,
      deviceType: order.deviceType,
      brand: order.brand,
      model: order.model,
      serial: order.serial,
      complaint: order.complaint,
      confidence: order.confidence,
      missingFields: order.missingFields,
      conflicts: order.conflicts,
    },
  });
}

function parsedFromOrder(order: Order): ParsedOrder {
  return {
    erpOrderId: order.erpOrderId,
    customerName: order.customerName,
    phone: order.phone,
    address: order.address,
    deviceType: order.deviceType,
    brand: order.brand,
    model: order.model,
    serial: order.serial,
    serial2: order.serial2,
    productionDate: order.productionDate,
    warrantyStatus: order.warrantyStatus,
    complaint: order.complaint,
    technician: order.technician,
    parts: order.parts,
    cost: order.cost,
    rawText: order.rawText ?? "",
  };
}

/**
 * Check if an inbox item is from today (createdAt >= today 00:00:00)
 */
function isToday(item: { createdAt: string }): boolean {
  const created = new Date(item.createdAt);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  created.setHours(0, 0, 0, 0);
  return created.getTime() === today.getTime();
}

/**
 * Send image to Maintenance Assistant webhook for extraction
 */
async function sendToMaintenanceWebhook(
  orderId: string,
  imageBase64: string,
  imageMimeType: string,
  casNumber: string | null
): Promise<{ success: boolean; error?: string; orderId?: string }> {
  const apiBase = process.env.MAINTENANCE_API_BASE;
  const webhookSecret = process.env.MAINTENANCE_WEBHOOK_SECRET;

  if (!apiBase || !webhookSecret) {
    return { success: false, error: "Maintenance webhook not configured" };
  }

  try {
    const response = await fetch(`${apiBase}/api/external/ingest`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-webhook-secret": webhookSecret,
      },
      body: JSON.stringify({
        orderId: casNumber ?? orderId,
        imageBase64,
        imageMimeType,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      return { success: false, error: `Webhook error: ${response.status} ${errorText}` };
    }

    const data = await response.json().catch(() => ({}));
    return { success: true, orderId: data.orderId ?? casNumber ?? orderId };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Poll Maintenance Assistant for results
 */
async function pollMaintenanceResult(orderId: string): Promise<MaintenanceResult | null> {
  const apiBase = process.env.MAINTENANCE_API_BASE;
  const webhookSecret = process.env.MAINTENANCE_WEBHOOK_SECRET;

  if (!apiBase || !webhookSecret) {
    return null;
  }

  const maxAttempts = 60; // 30 minutes with 30s intervals
  const intervalMs = 30000;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const response = await fetch(`${apiBase}/api/external/results?orderId=${encodeURIComponent(orderId)}`, {
        method: "GET",
        headers: {
          "x-webhook-secret": webhookSecret,
        },
      });

      if (!response.ok) {
        await new Promise((r) => setTimeout(r, intervalMs));
        continue;
      }

      const data = await response.json().catch(() => ({}));
      
      // Check if processing is complete
      if (data.status === "completed" || data.status === "done" || data.result) {
        const result = data.result ?? data;
        return {
          serialNumber: result.serialNumber ?? result.serial,
          brand: result.brand,
          model: result.model,
          productType: result.productType,
          productionDate: result.productionDate,
          warrantyStatus: result.warrantyStatus,
          confidence: result.confidence ?? result.score,
          source: "maintenance_webhook",
          raw: result,
        };
      }

      // Still processing, wait and retry
      await new Promise((r) => setTimeout(r, intervalMs));
    } catch (error) {
      console.warn("[Maintenance] Poll error:", error);
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  }

  return null;
}

/**
 * Convert blob URL to base64
 */
async function blobUrlToBase64(blobUrl: string): Promise<{ base64: string; mimeType: string } | null> {
  try {
    const response = await fetch(blobUrl);
    if (!response.ok) return null;
    const blob = await response.blob();
    const mimeType = blob.type || "image/jpeg";
    const arrayBuffer = await blob.arrayBuffer();
    const base64 = Buffer.from(arrayBuffer).toString("base64");
    return { base64, mimeType };
  } catch {
    return null;
  }
}

export async function processInboxItem(itemId: string): Promise<{
  orders: Order[];
  error?: string;
}> {
  const item = await getInboxItem(itemId);
  if (!item) return { orders: [], error: "Inbox item not found" };
  if (item.status !== "new") return { orders: [], error: "Item already processed" };

  const rawAttachments: unknown = item.attachments;
  const attachments: AttachmentRef[] = Array.isArray(rawAttachments)
    ? (rawAttachments as AttachmentRef[])
    : (() => {
        try {
          const parsed = JSON.parse((rawAttachments as string) ?? "[]");
          return Array.isArray(parsed) ? (parsed as AttachmentRef[]) : [];
        } catch {
          return [];
        }
      })();

  // Daily isolation: only process today's messages
  if (!isToday(item)) {
    await updateInboxItem(itemId, { status: "failed", error: "Old message (not today), skipped", processedAt: nowIso() });
    return { orders: [], error: "Old message (not today), skipped" };
  }

  await updateInboxItem(itemId, { status: "processing", error: null });
  await updateAgent(SULTAN_AGENT_ID, {
    status: "working",
    currentTask: "استخراج بيانات من رسائل الـ Inbox",
  });

  try {
    const raw = item.rawText?.trim() ?? "";
    if (!raw && attachments.length === 0) {
      throw new Error("الرسالة فاضية. الصق نصًا أو ارفع صورة ملصق.");
    }

    let parsed = raw ? await extractOrders(raw, { agentId: SULTAN_AGENT_ID }) : [];

    // صورة فقط: ننشئ بطاقة مبدئية ونرسلها لتطبيق الصيانة لاستخراج البيانات.
    if (!parsed.length && attachments.length > 0) {
      parsed = [
        {
          erpOrderId: null,
          customerName: null,
          phone: null,
          address: null,
          deviceType: null,
          brand: null,
          model: null,
          serial: null,
          serial2: null,
          productionDate: null,
          warrantyStatus: null,
          complaint: null,
          technician: null,
          parts: null,
          cost: null,
          rawText: "",
        },
      ];
    }

    if (!parsed.length) {
      throw new Error("لم يتم التعرف على أي طلب. تأكد من وجود اسم/هاتف/جهاز على الأقل.");
    }

    const created: Order[] = [];

    for (const orderData of parsed) {
      const score = scoreOrder(orderData);
      const conflicts = await detectConflicts(orderData);

      const order = await createOrder({
        inboxId: item.id,
        erpOrderId: orderData.erpOrderId,
        customerName: orderData.customerName,
        phone: orderData.phone,
        address: orderData.address,
        deviceType: orderData.deviceType,
        brand: orderData.brand,
        model: orderData.model,
        serial: orderData.serial,
        serial2: orderData.serial2,
        productionDate: orderData.productionDate,
        warrantyStatus: orderData.warrantyStatus,
        complaint: orderData.complaint,
        technician: orderData.technician,
        parts: orderData.parts,
        cost: orderData.cost,
        status: "draft",
        confidence: score.confidence,
        missingFields: score.missing,
        conflicts,
        rawText: orderData.rawText,
      });

      await addMemory({
        agentId: SULTAN_AGENT_ID,
        kind: "case",
        importance: Math.max(3, Math.round(score.confidence * 10)),
        orderId: order.id,
        content: [
          `طلب جديد: ${order.customerName ?? "اسم غير معروف"}`,
          order.erpOrderId ? `بلاغ ${order.erpOrderId}` : "رقم بلاغ MISSING",
          order.phone ? `هاتف ${order.phone}` : "هاتف MISSING",
          order.deviceType ? `جهاز ${order.deviceType}` : "جهاز MISSING",
          order.brand ? `ماركة ${order.brand}` : null,
          order.serial ? `سيريال ${order.serial}` : "سيريال MISSING",
          order.complaint ? `عطل: ${order.complaint}` : "عطل MISSING",
          `ثقة ${score.confidence}`,
        ]
          .filter(Boolean)
          .join(" | "),
      });

      await addAudit("agent:sultan", "order_created", order.id, {
        inboxId: item.id,
        confidence: score.confidence,
        conflicts,
      });

      // Process attachments via Maintenance Assistant webhook
      let hasAttachments = false;
      let webhookSuccess = false;
      let maintenanceResult: MaintenanceResult | null = null;
      const webhookResults: Array<{ attachment: AttachmentRef; result: MaintenanceResult | null; success: boolean }> = [];

      let maintenanceCapabilityDenied = false;
      if (attachments.length > 0) {
        hasAttachments = true;
        const canAnalyzeAttachments = await consumeCapabilityGrant({
          agentId: SULTAN_AGENT_ID,
          capability: "bridge.maintenance.analyze",
          resource: `order:${order.id}`,
          actor: `agent:${SULTAN_AGENT_ID}`,
        });
        if (!canAnalyzeAttachments) {
          maintenanceCapabilityDenied = true;
          await addAudit(`agent:${SULTAN_AGENT_ID}`, 'capability_denied', order.id, {
            capability: 'bridge.maintenance.analyze',
            resource: `order:${order.id}`,
          });
        }

        // Send attachments only after consuming one order-scoped capability grant.
        if (canAnalyzeAttachments) {
        for (const attachment of attachments) {
          let imageBase64: string | null = null;
          let imageMimeType = "image/jpeg";

          // Try to get base64 from dataUrl or blob URL
          if (attachment.dataUrl) {
            const match = attachment.dataUrl.match(/^data:([^;]+);base64,(.+)$/);
            if (match) {
              imageMimeType = match[1];
              imageBase64 = match[2];
            }
          } else if (attachment.url && attachment.url.startsWith("blob:")) {
            const converted = await blobUrlToBase64(attachment.url);
            if (converted) {
              imageBase64 = converted.base64;
              imageMimeType = converted.mimeType;
            }
          }

          if (imageBase64) {
            const casNumber = orderData.erpOrderId;
            const webhookResult = await sendToMaintenanceWebhook(
              order.id,
              imageBase64,
              imageMimeType,
              casNumber
            );

            let result: MaintenanceResult | null = null;
            if (webhookResult.success) {
              // Poll for results
              result = await pollMaintenanceResult(webhookResult.orderId ?? order.id);
            }
            
            webhookResults.push({ attachment, result, success: webhookResult.success });
            
            if (result) {
              webhookSuccess = true;
              // Use the FIRST successful result as the primary maintenanceResult
              // (Maintenance Assistant will have analyzed all; we take first success)
              if (!maintenanceResult) {
                maintenanceResult = result;
                
                // Update order with webhook results
                await updateOrder(order.id, {
                  serial: result.serialNumber ?? order.serial,
                  brand: result.brand ?? order.brand,
                  model: result.model ?? order.model,
                  productionDate: result.productionDate ?? order.productionDate,
                  warrantyStatus: result.warrantyStatus ?? order.warrantyStatus,
                  maintenanceResult: result,
                });
                
                await addAudit("agent:sultan", "maintenance_webhook_result", order.id, {
                  orderId: order.id,
                  result,
                  allResults: webhookResults.map(r => ({
                    attachmentName: r.attachment.name,
                    success: r.success,
                    serialNumber: r.result?.serialNumber,
                    confidence: r.result?.confidence
                  }))
                });
              }
            }
          }
        }
        }
      }

      // Refresh order after webhook processing
      const refreshedOrder = await getOrder(order.id);
      if (!refreshedOrder) continue;

      const finalScore = scoreOrder(parsedFromOrder(refreshedOrder));
      const finalConflicts = await detectConflicts(parsedFromOrder(refreshedOrder));
      
      await updateOrder(order.id, {
        confidence: finalScore.confidence,
        missingFields: finalScore.missing,
        conflicts: finalConflicts,
      });

      const finalOrder = await getOrder(order.id);
      if (!finalOrder) continue;

      // Automatic approval is opt-in and consumes a dedicated order-scoped grant.
      const autoApprovalEligible =
        finalOrder.autoApprove &&
        finalScore.confidence >= 0.9 &&
        finalConflicts.length === 0 &&
        !missingCritical(finalScore.missing) &&
        Boolean(finalOrder.serial && finalOrder.brand && finalOrder.model && finalOrder.erpOrderId);
      const autoApprovalGranted = autoApprovalEligible
        ? await consumeCapabilityGrant({
            agentId: SULTAN_AGENT_ID,
            capability: "orders.auto_approve",
            resource: `order:${order.id}`,
            actor: `agent:${SULTAN_AGENT_ID}`,
          })
        : false;
      const shouldAutoApprove = autoApprovalEligible && autoApprovalGranted;

      if (shouldAutoApprove) {
        await updateOrder(order.id, { status: "approved" });
        await addMemory({
          agentId: SULTAN_AGENT_ID,
          kind: "case",
          importance: 7,
          orderId: order.id,
          content: `طلب ${order.id} تمت الموافقة التلقائية عليه (ثقة ${Math.round(finalScore.confidence * 100)}%)`,
        });
        
        // AUTOMATION: Trigger injection immediately
        await createInjectionJob(order.id, "system");
      } else if (hasAttachments && webhookSuccess) {
        // Has webhook result but needs review
        await updateOrder(order.id, { status: "needs_review" });
        await ensureReviewApproval(
          finalOrder,
          "نتيجة تطبيق الصيانة مستلمة — تحتاج مراجعة قبل الاعتماد.",
        );
      } else if (hasAttachments) {
        // Has attachments but webhook failed or no result
        await updateOrder(order.id, { status: "needs_review" });
        await ensureReviewApproval(
          finalOrder,
          maintenanceCapabilityDenied
            ? "تم إيقاف الإرسال لخدمة الصيانة لعدم وجود تفويض capability صالح ومحدد لهذا الطلب."
            : "تم إنشاء مهمة تحليل صورة في تطبيق الصيانة — بانتظار النتيجة والمراجعة.",
        );
      } else {
        // No attachments - use AI-based logic
        const needsReview =
          !shouldAutoApprove ||
          finalConflicts.length > 0 ||
          missingCritical(finalScore.missing) ||
          finalScore.confidence < threshold() ||
          !orderData.serial;

        if (needsReview) {
          await updateOrder(order.id, { status: "needs_review" });
          await ensureReviewApproval(
            finalOrder,
            !finalOrder.autoApprove
              ? "الاعتماد التلقائي غير مفعّل لهذا الطلب؛ يلزم قرار بشري."
              : autoApprovalEligible && !autoApprovalGranted
                ? "لا يوجد تفويض اعتماد تلقائي صالح ومحدد لهذا الطلب؛ يلزم قرار بشري."
                : finalConflicts.length
                  ? "يوجد تعارض في البيانات."
                  : !orderData.serial
                    ? "الرقم المسلسل غير موجود — يحتاج صورة ملصق أو إدخال يدوي."
                    : "نسبة الثقة أقل من الحد المطلوب.",
          );
        } else {
          await updateOrder(order.id, { status: "approved" });
          
          // AUTOMATION: Trigger injection immediately
          await createInjectionJob(order.id, "system");
        }
      }

      const processedOrder = await getOrder(order.id);
      if (processedOrder) created.push(processedOrder);
    }

    const approved = created.filter((o) => o.status === "approved").length;
    const review = created.filter((o) => o.status === "needs_review").length;

    await addMessage(
      "team",
      "agent",
      SULTAN_AGENT_ID,
      `خلصت ${created.length} طلب من الـ Inbox: ${approved} جاهز للاعتماد، و${review} محتاج مراجعة. ` +
        (review ? "افتح طابور الموافقات عشان تراجع النواقص والتعارضات." : ""),
      { kind: "inbox_processed", inboxId: item.id, orderIds: created.map((o) => o.id) },
    );

    await updateInboxItem(itemId, { status: "processed", processedAt: nowIso() });
    return { orders: created };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await updateInboxItem(itemId, { status: "failed", error: message, processedAt: nowIso() });
    await addMessage("team", "system", null, `تعذر معالجة رسالة من الـ Inbox: ${message}`, {
      kind: "inbox_failed",
      inboxId: itemId,
    });
    await addAudit("agent:sultan", "inbox_failed", itemId, { error: message });
    return { orders: [], error: message };
  } finally {
    await updateAgent(SULTAN_AGENT_ID, { status: "idle", currentTask: null });
  }
}

export async function processAllNewInbox(): Promise<number> {
  const items = (await getInboxItems(30)).filter((i) => i.status === "new" && isToday(i));
  let processed = 0;
  for (const item of items) {
    const result = await processInboxItem(item.id);
    if (!result.error) processed++;
  }
  return processed;
}

export async function handleMaintenanceResult(
  jobId: string,
  result: MaintenanceResult,
): Promise<Order | null> {
  const orderId = (result as { orderId?: string }).orderId;
  if (!orderId) return null;

  const order = await getOrder(orderId);
  if (!order) return null;

  const nextSerial = result.serialNumber ?? order.serial;
  const nextBrand = result.brand ?? order.brand;
  const nextModel = result.model ?? order.model;
  const nextProduction = result.productionDate ?? order.productionDate;
  const nextWarranty = result.warrantyStatus ?? order.warrantyStatus;

  await updateOrder(order.id, {
    serial: nextSerial,
    brand: nextBrand,
    model: nextModel,
    productionDate: nextProduction,
    warrantyStatus: nextWarranty,
    maintenanceResult: result,
  });

  const refreshed = await getOrder(order.id);
  if (!refreshed) return null;

  const score = scoreOrder(parsedFromOrder(refreshed));
  const conflicts = await detectConflicts(parsedFromOrder(refreshed));
  await updateOrder(order.id, {
    confidence: score.confidence,
    missingFields: score.missing,
    conflicts,
  });

  const finalOrder = await getOrder(order.id);
  if (!finalOrder) return null;

  const autoApprovalEligible =
    finalOrder.autoApprove &&
    conflicts.length === 0 &&
    !missingCritical(score.missing) &&
    score.confidence >= threshold() &&
    Boolean(finalOrder.serial && finalOrder.brand && finalOrder.model && finalOrder.erpOrderId);
  const autoApprovalGranted = autoApprovalEligible
    ? await consumeCapabilityGrant({
        agentId: SULTAN_AGENT_ID,
        capability: "orders.auto_approve",
        resource: `order:${order.id}`,
        actor: `agent:${SULTAN_AGENT_ID}`,
      })
    : false;
  const needsReview = !autoApprovalEligible || !autoApprovalGranted;

  if (needsReview) {
    await updateOrder(order.id, { status: "needs_review" });
    await ensureReviewApproval(
      finalOrder,
      !finalOrder.autoApprove
        ? "الاعتماد التلقائي غير مفعّل لهذا الطلب؛ يلزم قرار بشري."
        : autoApprovalEligible && !autoApprovalGranted
          ? "لا يوجد تفويض اعتماد تلقائي صالح ومحدد لهذا الطلب؛ يلزم قرار بشري."
          : "نتيجة تطبيق الصيانة لم ترفع شروط الجودة المطلوبة.",
    );
  } else {
    await updateOrder(order.id, { status: "approved" });
    
    // AUTOMATION: Trigger injection immediately
    await createInjectionJob(order.id, "system");
  }

  await addMemory({
    agentId: SULTAN_AGENT_ID,
    kind: "case",
    importance: 7,
    orderId: order.id,
    content:
      `تحليل تطبيق الصيانة للطلب ${order.id}: ` +
      `سيريال ${nextSerial ?? "MISSING"} | ماركة ${nextBrand ?? "MISSING"} | ` +
      `موديل ${nextModel ?? "MISSING"} | ضمان ${nextWarranty ?? "MISSING"}`,
  });

  await addAudit("agent:sultan", "maintenance_result", jobId, {
    orderId: order.id,
    result,
  });

  await addMessage(
    "team",
    "agent",
    SULTAN_AGENT_ID,
    `تطبيق الصيانة رجّع نتيجة للطلب ${finalOrder.customerName ?? finalOrder.id}: ` +
      `سيريال ${nextSerial ?? "MISSING"}، ضمان ${nextWarranty ?? "MISSING"}. ` +
      (needsReview ? "الطلب لسه محتاج مراجعة." : "الطلب بقى جاهز للاعتماد."),
    { kind: "maintenance_result", orderId: order.id },
  );

  return getOrder(order.id);
}

export async function createInjectionJob(orderId: string, actor: string): Promise<{
  jobId?: string;
  error?: string;
}> {
  const order = await getOrder(orderId);
  if (!order) return { error: "الطلب غير موجود" };
  if (order.status !== "approved" && order.status !== "injecting") {
    return { error: "الطلب لازم يكون معتمدًا قبل الحقن" };
  }

  const activeJob = (await getBridgeJobs("erp_inject", 100)).find(
    (job) => {
      const payload = typeof job.payload === "string" ? safeJson(job.payload) : job.payload;
      return String((payload as Record<string, unknown>)?.internalOrderId ?? "") === order.id;
    },
  );
  if (activeJob) {
    return { error: "يوجد مهمة حقن نشطة لهذا الطلب بالفعل" };
  }

  if (!order.erpOrderId) return { error: "رقم البلاغ (CAS) مطلوب قبل الحقن" };
  if (!order.serial) return { error: "الرقم المسلسل مطلوب قبل الحقن" };
  if (!order.brand) return { error: "الماركة مطلوبة قبل الحقن" };
  if (!order.model) return { error: "الموديل مطلوب قبل الحقن" };

  const payload = buildErpPayload(order);
  const now = nowIso();
  const persistJob = async (tx: any) => {
    const jobId = generateId('job');
    await tx.insert(bridgeJobsV2).values({
      id: jobId,
      type: 'erp_inject',
      status: 'pending',
      payload: JSON.stringify(payload),
      result: null,
      error: null,
      createdAt: now,
      updatedAt: now,
    });
    await tx.update(ordersV2).set({
      status: 'injecting',
      erpPayload: JSON.stringify(payload),
      updatedAt: now,
    }).where(eq(ordersV2.id, order.id));
    await tx.insert(auditLogV2).values({
      id: generateId('audit'),
      actor,
      action: 'erp_injection_queued',
      target: order.id,
      details: JSON.stringify({ jobId, payload }),
      createdAt: now,
    });
    return jobId;
  };

  let jobId: string;
  if (actor === 'human') {
    jobId = await db.transaction(persistJob);
  } else {
    const capabilityAgentId = actor === 'system'
      ? SULTAN_AGENT_ID
      : actor.startsWith('agent:')
        ? actor.slice('agent:'.length)
        : '';
    const result = capabilityAgentId
      ? await withCapabilityGrant({
          agentId: capabilityAgentId,
          capability: 'bridge.erp.inject',
          resource: `order:${orderId}`,
          actor,
        }, persistJob)
      : { authorized: false as const };
    if (!result.authorized || !result.value) {
      await updateOrder(order.id, { status: 'needs_review' });
      await ensureReviewApproval(order, 'تم إيقاف الحقن الآلي لعدم وجود تفويض capability صالح ومحدد لهذا الطلب.');
      await addAudit(actor, 'capability_denied', order.id, {
        capability: 'bridge.erp.inject',
        resource: `order:${orderId}`,
      });
      return { error: 'CAPABILITY_GRANT_REQUIRED' };
    }
    jobId = result.value;
  }
  try {
    await addMessage(
      "team",
      "system",
      null,
      `تم تجهيز حقن الطلب ${order.customerName ?? order.id} في ERP. افتح صفحة الطلب في البوابة، وشغّل الإضافة للتنفيذ.`,
      { kind: "erp_injection_queued", orderId: order.id, jobId },
    );
  } catch (notificationError) {
    console.error('[erp-injection] queued job notification failed:', notificationError);
  }

  return { jobId };
}

export async function handleInjectionResult(
  jobId: string,
  result: {
    success: boolean;
    readback?: Record<string, unknown>;
    error?: string;
    screenshot?: string;
  },
): Promise<Order | null> {
  const orderId =
    (result.readback?.internalOrderId as string | undefined) ??
    (result as { orderId?: string }).orderId;
  if (!orderId) return null;
  const order = await getOrder(orderId);
  if (!order) return null;

  if (!result.success) {
    await updateOrder(order.id, {
      status: "failed",
      injectionResult: { ...result, jobId },
    });
    if (!(await hasPendingApproval(order.id))) {
      await createApproval({
        type: "erp_injection",
        orderId: order.id,
        agentId: SULTAN_AGENT_ID,
        risk: "high",
        payload: {
          reason: result.error ?? "فشل الحقن",
          order: order.customerName,
          jobId,
        },
      });
    }
    await addMemory({
      agentId: SULTAN_AGENT_ID,
      kind: "correction",
      importance: 9,
      orderId: order.id,
      content: `فشل حقن الطلب ${order.id}: ${result.error ?? "خطأ غير معروف"}`,
    });
    await addAudit("extension", "erp_injection_failed", order.id, { jobId, result });
    await addMessage(
      "team",
      "system",
      null,
      `فشل حقن الطلب ${order.customerName ?? order.id} في ERP: ${result.error ?? "خطأ غير معروف"}. تم إيقاف الطلب وفتح مراجعة.`,
      { kind: "erp_injection_failed", orderId: order.id },
    );
    return getOrder(order.id);
  }

  const readbackSerial = String(result.readback?.serial ?? "").trim();
  const serialMatches = !readbackSerial || readbackSerial === (order.serial ?? "");
  const status = serialMatches ? "verified" : "injected";

  await updateOrder(order.id, {
    status,
    injectionResult: { ...result, jobId },
  });

  // Memory injection on successful injection
  if (serialMatches) {
    await addMemory({
      agentId: SULTAN_AGENT_ID,
      kind: "case",
      importance: 6,
      orderId: order.id,
      content: `تم حقن الطلب ${order.id} والتحقق من السيريال ${order.serial}`,
    });
  } else {
    await addMemory({
      agentId: SULTAN_AGENT_ID,
      kind: "correction",
      importance: 9,
      orderId: order.id,
      content: `تم الحقن لكن السيريال في ERP (${readbackSerial}) لا يطابق المتوقع (${order.serial})`,
    });
  }

  await addAudit("extension", "erp_injection_result", order.id, {
    jobId,
    status,
    result,
  });

  await addMessage(
    "team",
    "agent",
    SULTAN_AGENT_ID,
    serialMatches
      ? `تم حقن الطلب ${order.customerName ?? order.id} في ERP والتحقق من السيريال. ✅`
      : `تم الحقن لكن فيه اختلاف في السيريال: ERP فيه ${readbackSerial} والمتوقع ${order.serial}. راجع قبل الاعتماد. ⚠️`,
    { kind: "erp_injection_result", orderId: order.id, status },
  );

  return getOrder(order.id);
}

function isUsableSummary(text: string): boolean {
  const value = text.trim();
  if (value.length < 30) return false;
  if (
    /(thinking process|reasoning|analysis|point\s*\d|step\s*\d|analyze the|we need|let'?s think)/i.test(
      value,
    )
  ) {
    return false;
  }
  return /[.!?؟،]\s*$/.test(value);
}

export async function generateDailyBrief(): Promise<string> {
  const stats = await getStats();
  const orders = await getOrders(40);
  const pending = await getApprovals("pending");
  const review = orders.filter((o) => o.status === "needs_review");
  const failed = orders.filter((o) => o.status === "failed");
  const approved = orders.filter((o) => o.status === "approved");
  const injecting = orders.filter((o) => o.status === "injecting");

  const lines = [
    `📋 ملخص المكتب — ${new Intl.DateTimeFormat("ar-EG", { dateStyle: "full", timeZone: "Africa/Cairo" }).format(new Date())}`,
    "",
    `• طلبات اليوم: ${stats.ordersToday}`,
    `• جاهزة للاعتماد: ${approved.length}`,
    `• تحتاج مراجعة: ${review.length}`,
    `• قيد الحقن: ${injecting.length}`,
    `• موافقات معلقة: ${pending.length}`,
    `• فشل: ${failed.length}`,
    `• توكنز اليوم: ${stats.tokensToday.toLocaleString("ar-EG")} (تكلفة ${stats.costToday.toFixed(4)}$)`,
  ];

  if (review.length) {
    lines.push("", "أهم الطلبات المحتاجة مراجعة:");
    for (const order of review.slice(0, 5)) {
      const missing = Array.isArray(order.missingFields)
        ? (order.missingFields as unknown[])
        : (safeJson(order.missingFields) as unknown[] | null) ?? [];
      lines.push(
        `  - ${order.customerName ?? "بدون اسم"} — ${order.deviceType ?? "جهاز؟"} — ` +
          `نواقص: ${missing.join("، ") || "لا يوجد"} — ثقة ${Math.round(order.confidence * 100)}%`,
      );
    }
  }

  if (failed.length) {
    lines.push("", "طلبات فاشلة تحتاج تدخل:");
    for (const order of failed.slice(0, 5)) {
      lines.push(`  - ${order.customerName ?? order.id} — ${order.injectionResult ? "راجع نتيجة الحقن" : "خطأ"}`);
    }
  }

  const deterministic = lines.join("\n");

  let text = deterministic;
  if (process.env.LLM_MOCK !== "true") {
    try {
      const result = await callLLM({
        system:
          "أنت نور، مديرة العمليات. اكتبي ملخصًا يوميًا مختصرًا جدًا بالعربية المصرية المهنية بناءً على الأرقام. لا تخترعي أرقامًا. اذكري أهم 3 نقاط فقط.",
        messages: [{ role: "user", content: deterministic }],
        temperature: 0.2,
        maxTokens: 500,
        agentId: OPS_AGENT_ID,
      });
      if (result.provider !== "mock" && result.text.trim() && isUsableSummary(result.text)) {
        text = `${deterministic}\n\n— نور:\n${result.text.trim()}`;
      }
    } catch {
      // keep deterministic
    }
  }

  await addMessage("team", "agent", OPS_AGENT_ID, text, { kind: "daily_brief" });
  await addMemory({
    agentId: OPS_AGENT_ID,
    kind: "reflection",
    importance: 6,
    content: `ملخص يومي: ${stats.ordersToday} طلب، ${pending.length} موافقة معلقة، ${review.length} مراجعة، ${failed.length} فشل.`,
  });
  await addAudit("agent:ops", "daily_brief", null, { stats });
  return text;
}

export async function generateWeeklyReflection(): Promise<string> {
  const orders = await getOrders(200);
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const recent = orders.filter((order) => {
    const created = new Date(order.createdAt).getTime();
    return Number.isFinite(created) && created >= weekAgo;
  });

  const conflictsOf = (o: typeof recent[number]): unknown[] => {
    const parsed = Array.isArray(o.conflicts) ? o.conflicts : safeJson(o.conflicts);
    return Array.isArray(parsed) ? parsed : [];
  };

  const verified = recent.filter((o) => o.status === "verified").length;
  const injected = recent.filter((o) => o.status === "injected").length;
  const failed = recent.filter((o) => o.status === "failed").length;
  const review = recent.filter((o) => o.status === "needs_review").length;
  const conflicts = recent.filter((o) => conflictsOf(o).length > 0).length;
  const missingSerial = recent.filter((o) => !o.serial).length;
  const missingCas = recent.filter((o) => !o.erpOrderId).length;

  const brandCounts = new Map<string, number>();
  for (const order of recent) {
    const brand = order.brand?.trim();
    if (!brand) continue;
    brandCounts.set(brand, (brandCounts.get(brand) ?? 0) + 1);
  }
  const topBrands = [...brandCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([brand, count]) => `${brand} (${count})`);

  const recommendation = missingCas
    ? "أكبر تسريب: رسائل بدون رقم بلاغ CAS — اطلب تثبيت رقم البلاغ في أول رسالة لكل طلب."
    : missingSerial
      ? "أكبر تسريب: سيريال ناقص — فعّل رفع صور الملصقات قبل المراجعة."
      : conflicts
        ? "معظم المراجعات سببها تعارض بيانات — راجع مصدر كل رسالة قبل الدمج."
        : failed
          ? "يوجد فشل حقن — راجع سجل الجسر وإعدادات العربي ديف."
          : "الخط مستقر. استمر في مراجعة الطلبات منخفضة الثقة فقط.";

  const lines = [
    `📊 انعكاس أسبوعي — آخر 7 أيام`,
    "",
    `• إجمالي الطلبات: ${recent.length}`,
    `• متحقق: ${verified} | محقون: ${injected} | فشل: ${failed}`,
    `• تحتاج مراجعة الآن: ${review}`,
    `• موافقات معلقة الآن: ${(await getApprovals("pending")).length}`,
    `• طلبات بها تعارض: ${conflicts}`,
    `• طلبات بلا سيريال: ${missingSerial}`,
    `• طلبات بلا رقم بلاغ: ${missingCas}`,
    `• أكثر الماركات: ${topBrands.length ? topBrands.join("، ") : "لا توجد بيانات"}`,
    "",
    `توصية نور: ${recommendation}`,
  ];

  const text = lines.join("\n");

  await addMemory({
    agentId: OPS_AGENT_ID,
    kind: "reflection",
    importance: 7,
    content: text.replace(/\n+/g, " | ").slice(0, 900),
  });
  await addMessage("team", "agent", OPS_AGENT_ID, text, { kind: "weekly_reflection" });
  await addAudit("agent:ops", "weekly_reflection", null, {
    recent: recent.length,
    verified,
    failed,
    conflicts,
    missingSerial,
    missingCas,
  });

  return text;
}