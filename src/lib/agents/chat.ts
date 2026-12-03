import {
  addMemory,
  addMessage,
  getAgent,
  getAgents,
  getApprovals,
  getMessages,
  getOrders,
  retrieveMemories,
} from "../db";
import { callLLM, type LLMMessage } from "../llm";
import type { Message } from "../types";
import { buildFallbackReply, cleanReply, isDegenerateReply } from "../ai/guardrails";

function stateSummary(): string {
  const orders = getOrders(30);
  const pending = getApprovals("pending");
  const counts = {
    needs_review: orders.filter((o) => o.status === "needs_review").length,
    approved: orders.filter((o) => o.status === "approved").length,
    injecting: orders.filter((o) => o.status === "injecting").length,
    failed: orders.filter((o) => o.status === "failed").length,
    verified: orders.filter((o) => o.status === "verified").length,
  };
  const latest = orders
    .slice(0, 4)
    .map(
      (o) =>
        `  - ${o.customerName ?? "بدون اسم"} | ${o.deviceType ?? "جهاز؟"} | ${o.status} | ثقة ${Math.round(o.confidence * 100)}%`,
    )
    .join("\n");

  return [
    `- إجمالي الطلبات المعروضة: ${orders.length}`,
    `- تحتاج مراجعة: ${counts.needs_review}`,
    `- جاهزة للاعتماد: ${counts.approved}`,
    `- قيد الحقن: ${counts.injecting}`,
    `- تم التحقق: ${counts.verified}`,
    `- فشل: ${counts.failed}`,
    `- موافقات معلقة: ${pending.length}`,
    latest ? `- آخر الطلبات:\n${latest}` : "- لا توجد طلبات بعد.",
  ].join("\n");
}

function mockAgentReply(agentId: string, state: string, message: string): string {
  if (agentId === "ops") {
    return [
      "أنا نور — مديرة العمليات. (وضع المحاكاة: مفيش نموذج متصل، فهذا رد تشغيلي جاهز وليس تحليلًا ذكيًا.)",
      "",
      "حالة المكتب الآن:",
      state,
      "",
      `طلبك: "${message.slice(0, 160)}"`,
      "",
      "الخطوة المقترحة: لو الطلب يخص بيانات السلطان، الصقه في الـ Inbox وخليفة هيستخرجه. لو محتاج ملخصًا، اضغط زر «الملخص اليومي». ولو محتاج قرارًا، راجع طابور الموافقات.",
    ].join("\n");
  }
  return [
    "أنا خليفة — مساعد تشغيل السلطان. (وضع المحاكاة: مفيش نموذج متصل، فهذا رد تشغيلي جاهز.)",
    "",
    "حالة المكتب الآن:",
    state,
    "",
    "الصق رسائل الفنيين أو ارفع صور الملصقات في الـ Inbox، وأنا هستخرج الحقول وأحدد النواقص والتعارضات وأجهز بطاقة الطلب. أي حقن في ERP محتاج اعتمادك أولًا.",
  ].join("\n");
}

export async function chatWithAgent(input: {
  agentId: string;
  channelId: string;
  message: string;
}): Promise<{ human: Message; agent: Message }> {
  const agent = getAgent(input.agentId);
  if (!agent) throw new Error("الوكيل غير موجود");

  const text = input.message.trim();
  if (!text) throw new Error("الرسالة فارغة");

  const human = addMessage(input.channelId, "human", "human", text);
  const history = getMessages(input.channelId, 18);
  const memories = retrieveMemories(agent.id, text, 6);
  const agents = getAgents();

  const memoryBlock = memories.length
    ? memories.map((m) => `- [${m.kind}] ${m.content}`).join("\n")
    : "- لا توجد ذكريات ذات صلة.";

  const system = `${agent.persona}

حالة المكتب الآن:
${stateSummary()}

ذكريات ذات صلة من سجل الحالات:
${memoryBlock}

تعليمات إضافية:
- ردّ في حدود دورك وصلاحياتك فقط.
- لا تدّع تنفيذ إجراء لم تنفذه أداة فعلًا.
- لو المستخدم طلب شيئًا خارج صلاحياتك، اشرح الخطوة الصحيحة.
- كن مختصرًا وعمليًا.`;

  const messages: LLMMessage[] = history
    .filter((m) => m.id !== human.id)
    .map((m) => {
      if (m.senderType === "human") {
        return { role: "user" as const, content: m.content };
      }
      if (m.senderType === "agent" && m.senderId === agent.id) {
        return { role: "assistant" as const, content: m.content };
      }
      if (m.senderType === "agent") {
        const sender = agents.find((a) => a.id === m.senderId);
        return {
          role: "user" as const,
          content: `[زميلك ${sender?.name ?? m.senderId}]: ${m.content}`,
        };
      }
      return { role: "user" as const, content: `[نظام]: ${m.content}` };
    });

  messages.push({ role: "user", content: text });

  const result = await callLLM({
    system,
    messages,
    temperature: 0.4,
    maxTokens: 1400,
    agentId: agent.id,
  });

  const rawReply =
    result.provider === "mock"
      ? mockAgentReply(agent.id, stateSummary(), text)
      : cleanReply(result.text, { maxChars: 1600 });

  // حتى لو الموديل ضعيف أو رجّع رموز/لغة غلط/تكرار، ما نمرّرش الرد الخام للمستخدم.
  const replyText =
    !rawReply || isDegenerateReply(rawReply, text)
      ? buildFallbackReply(agent.name, result.provider === "mock" ? "offline" : "weak")
      : rawReply;

  const reply = addMessage(input.channelId, "agent", agent.id, replyText || "لم أستطع توليد رد.", {
    provider: result.provider,
    model: result.model,
    promptTokens: result.promptTokens,
    completionTokens: result.completionTokens,
  });

  addMemory({
    agentId: agent.id,
    kind: "case",
    importance: 4,
    content: `محادثة: المستخدم قال "${text.slice(0, 280)}"`,
  });

  return { human, agent: reply };
}
