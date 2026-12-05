/**
 * اختبار تكامل الاستخراج مع FreeLLMAPI.
 * يتحقق من:
 *  1) الاتصال بمزوّد النموذج (ليس mock).
 *  2) الاستخراج القاعدي (offline).
 *  3) إثراء الموديل الحقيقي للبيانات الناقصة.
 *
 * التشغيل:
 *   node --env-file=.env.local --import tsx scripts/test-llm-extract.ts
 * أو:
 *   FREELLM_API_KEY=... FREELLM_MODEL=llama-3.3-70b npx tsx scripts/test-llm-extract.ts
 */
import { detectConflicts, extractOrders, scoreOrder } from "../src/lib/pipeline/extract";
import { callLLM } from "../src/lib/llm";

const sample = `رسالة واتساب من الفني:
رقم البلاغ CAS1234567890
العميل: محمد أحمد - 01012345678
العنوان: 15 شارع النصر مدينة نصر
تكييف كاريير موديل 53KHS
سيريال: 1234567890
الشكوى: لا يبرد وصوت عالي
تكلفة متوقعة 350 جنيه`;

function assert(condition: unknown, message: string): void {
  if (!condition) throw new Error(`FAIL: ${message}`);
  console.log(`ok  ${message}`);
}

async function main() {
  const model = process.env.FREELLM_MODEL || "(default)";
  console.log(`model: ${model}`);
  console.log(`mock: ${process.env.LLM_MOCK === "true"}`);

  const probe = await callLLM({
    messages: [{ role: "user", content: "أرجع كلمة واحدة فقط: تم" }],
    maxTokens: 20,
    temperature: 0,
  });
  assert(probe.provider !== "mock", `المزوّد متصل (${probe.provider}:${probe.model})`);

  const heuristic = (await extractOrders(sample, { agentId: "sultan", useLLM: false }))[0]!;
  console.log("heuristic:", {
    phone: heuristic.phone,
    name: heuristic.customerName,
    cas: heuristic.erpOrderId,
    serial: heuristic.serial,
    brand: heuristic.brand,
    model: heuristic.model,
  });
  assert(heuristic.phone === "01012345678", `الهاتف heuristic (=${heuristic.phone})`);

  const refined = await extractOrders(sample, { agentId: "sultan", forceLLM: true });
  assert(refined.length >= 1, "استخراج طلب واحد على الأقل");
  const order = refined[0]!;

  assert(order.erpOrderId === "CAS1234567890", `CAS صحيح (=${order.erpOrderId})`);
  assert(order.customerName?.includes("محمد") === true, `اسم العميل (=${order.customerName})`);
  assert(order.phone === "01012345678", `رقم الهاتف (=${order.phone})`);
  assert(order.serial === "1234567890", `السيريال (=${order.serial})`);
  assert(order.brand?.includes("كاريير") === true, `الماركة (=${order.brand})`);
  assert(order.model?.includes("53KHS") === true, `الموديل (=${order.model})`);
  assert(order.deviceType?.includes("تكييف") === true, `نوع الجهاز (=${order.deviceType})`);

  const score = scoreOrder(order);
  console.log("score:", score);
  console.log("conflicts:", await detectConflicts(order));
  assert(score.confidence >= 0.85, `الثقة عالية (${score.confidence})`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
