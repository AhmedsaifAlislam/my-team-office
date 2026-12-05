// DEPRECATED: This is now fallback-only. The deterministic pipeline uses
// Maintenance Assistant webhook (`/api/external/ingest`) as primary extraction
// engine, with AI-based extraction (via FreeLLMAPI) as fallback only.
// See src/lib/pipeline/process.ts for the webhook flow.

import { cleanText, extractPhone, normalizeArabic, normalizeDigits } from "../arabic";
import { getOrderBySerial } from "@/db";
import { callLLM } from "../llm";

export interface ParsedOrder {
  erpOrderId: string | null;
  customerName: string | null;
  phone: string | null;
  address: string | null;
  deviceType: string | null;
  brand: string | null;
  model: string | null;
  serial: string | null;
  serial2: string | null;
  productionDate: string | null;
  warrantyStatus: string | null;
  complaint: string | null;
  technician: string | null;
  parts: string | null;
  cost: number | null;
  rawText: string;
}

export interface OrderScore {
  confidence: number;
  missing: string[];
}

export const DEVICE_KEYWORDS: Array<{ label: string; patterns: string[] }> = [
  { label: "تكييف", patterns: ["تكييف", "مكيف", "سبليت", "شباك", "inverter", "air conditioner", "ac"] },
  { label: "ثلاجة", patterns: ["ثلاجه", "ثلاجة", "مبرد", "فريزر", "ديب فريزر", "fridge", "refrigerator"] },
  { label: "غسالة", patterns: ["غساله", "غسالة", "غسالات", "washing machine"] },
  { label: "غسالة أطباق", patterns: ["غساله اطباق", "غسالة أطباق", "dishwasher"] },
  { label: "بوتاجاز", patterns: ["بوتاجاز", "طباخ", " cooker", "cooker", "stove"] },
  { label: "سخان", patterns: ["سخان", "heater", "water heater"] },
  { label: "ميكروويف", patterns: ["ميكروويف", "microwave"] },
  { label: "شاشة", patterns: ["شاشه", "شاشة", "تلفزيون", "tv", "television"] },
];

export const KNOWN_BRANDS = [
  "كاريير", "carrier", "شارب", "sharp", "توشيبا", "toshiba", "سامسونج", "samsung",
  "ال جي", "إل جي", "lg", "بيكو", "beko", "وايت ويل", "white whale", "فريش", "fresh",
  "يونيون اير", "يونيون إير", "unionaire", "ميديا", "midea", "هايسنس", "hisense",
  "زانوسي", "zanussi", "كريازي", "kiriazi", "تورنيدو", "tornado", "اريستون", "ariston",
  "اوليمبك", "olympic", "جاك", "jack", "هاير", "haier", "باناسونيك", "panasonic",
];

const COMPLAINT_HINTS = [
  "عطل", "مش", "لا ", "صوت", "تسريب", "مياه", "تبريد", "سخونه", "رائحه", "اهتزاز",
  "بيفصل", "مبيقفلش", "مش شغال", "لا يعمل", "لا يبرد", "مش بيسخن", "توقف", "خطا", "error",
];

const ADDRESS_HINTS = [
  "شارع", "ش ", "مدينه", "مدينة", "محافظه", "محافظة", "منطقه", "منطقة", "عماره", "عمارة",
  "برج", "الحي", "حي ", "الجيزه", "الجيزة", "القاهره", "القاهرة", "الاسكندريه", "الإسكندرية",
  "المعادي", "المهندسين", "مدينه نصر", "مدينة نصر", "شبرا", "فيصل", "الهرم", "6 اكتوبر",
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function labelValue(block: string, labels: string[]): string | null {
  const lines = block.split("\n");
  const sorted = [...labels].sort((a, b) => b.length - a.length);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const normLine = normalizeArabic(line);
    for (const label of sorted) {
      const nLabel = normalizeArabic(label);
      const idx = normLine.indexOf(nLabel);
      if (idx === -1) continue;

      // نأخذ النص بعد المطابقة الفعلية، لا بعد أول `:` في السطر،
      // وإلا يختلط «العميل: محمد - 0101...» مع رقم الهاتف.
      const afterLabel = line.slice(idx + label.length).replace(/^[\s:：\-–—=]+/, "").trim();
      if (afterLabel) return afterLabel;

      const next = lines[i + 1]?.trim();
      if (next && !/[:：]/.test(next)) return next;
    }
  }
  return null;
}

function findDevice(text: string): string | null {
  const norm = normalizeArabic(text);
  for (const device of DEVICE_KEYWORDS) {
    if (device.patterns.some((p) => norm.includes(normalizeArabic(p)))) return device.label;
  }
  return null;
}

function findBrand(text: string): string | null {
  const norm = normalizeArabic(text);
  for (const brand of KNOWN_BRANDS) {
    if (norm.includes(normalizeArabic(brand))) {
      return brand
        .replace(/\bcarrier\b/i, "كاريير")
        .replace(/\bsharp\b/i, "شارب")
        .replace(/\btoshiba\b/i, "توشيبا")
        .replace(/\bsamsung\b/i, "سامسونج")
        .replace(/\blg\b/i, "LG")
        .replace(/\bbeko\b/i, "بيكو");
    }
  }
  return null;
}

function findSerial(text: string): string | null {
  const labeled = labelValue(text, ["الرقم المسلسل", "السيريال", "سيريال", "serial", "serial number", "رقم مسلسل", "سريال"]);
  if (labeled) {
    const match = normalizeDigits(labeled).match(/[A-Z0-9-]{5,}/i);
    if (match && !/^CAS\d{10,}$/i.test(match[0])) return match[0];
  }
  const candidates = normalizeDigits(text).match(/\b[A-Z0-9-]{8,}\b/gi) ?? [];
  for (const candidate of candidates) {
    if (/^CAS\d{10,}$/i.test(candidate)) continue;
    const digits = candidate.replace(/\D/g, "");
    if (digits.length < 4) continue;
    if (/^0?1[0125]\d{8}$/.test(candidate)) continue;
    if (/^\d{11}$/.test(candidate)) continue;
    return candidate;
  }
  return null;
}

function findErpOrderId(text: string): string | null {
  const labeled = labelValue(text, [
    "رقم البلاغ",
    "رقم الامر",
    "رقم الأمر",
    "رقم الطلب",
    "order id",
    "orderid",
    "order",
  ]);
  const source = labeled ?? text;
  const direct = normalizeDigits(source).match(/\bCAS\s*\d{10,}\b/i);
  if (direct) return direct[0].replace(/\s+/g, "").toUpperCase();

  if (labeled) {
    const digits = normalizeDigits(labeled).match(/\d{10,}/);
    if (digits) return `CAS${digits[0]}`;
  }
  return null;
}

/**
 * الاسم المباشر من وسم صريح («الاسم:»). لو الوسم «العميل:» نستخرج الجزء
 * العربي فقط حتى لا يلتصق رقم الهاتف بالاسم.
 */
function directName(block: string): string | null {
  const labeled = labelValue(block, ["الاسم", "اسم العميل"]);
  if (labeled) return labeled.split(/\s*[-–—|]\s*/)[0]!.trim() || null;

  const customer = labelValue(block, ["العميل", "customer", "customer name"]);
  if (!customer) return null;
  const name = customer.split(/\s*[-–—|]\s*/)[0]!.trim();
  return name && !/\d{3,}/.test(name) ? name : null;
}

function validEgyptianPhone(value: string | null): string | null {
  if (!value) return null;
  const digits = normalizeDigits(value).replace(/\D/g, "");
  const local = digits.replace(/^20/, "0");
  if (!/^01[0125]\d{8}$/.test(local)) return null;
  return local;
}

function findValidPhone(text: string): string | null {
  const normalized = normalizeDigits(text);
  const matches =
    normalized.match(/(?:\+?20|0)?1[0125][\s-]?\d{4}[\s-]?\d{4}/g) ?? [];
  for (const match of matches) {
    const valid = validEgyptianPhone(match);
    if (valid) return valid;
  }
  return null;
}

function findPhoneAfterLabel(block: string): string | null {
  for (const label of ["التليفون", "الهاتف", "الموبايل", "phone", "mobile", "tel"]) {
    const match = block.match(
      new RegExp(`${escapeRegex(label)}\\s*[:：\\-–—=]?\\s*((?:\\+?20|0)?1[0125][\\s-]?\\d{4}[\\s-]?\\d{4})`, "i"),
    );
    if (match?.[1]) return match[1];
  }
  return null;
}

function findModel(text: string): string | null {
  const labeled = labelValue(text, ["الموديل", "موديل", "model", "الطراز"]);
  if (labeled) {
    const match = normalizeDigits(labeled).match(/[A-Z0-9][A-Z0-9./-]{2,}/i);
    if (match) return match[0];
    return labeled.split(/\s+/)[0] || null;
  }
  const candidates = normalizeDigits(text).match(/\b[A-Z]{2,5}[-/]?\d{2,5}[A-Z0-9/-]*\b/g) ?? [];
  for (const candidate of candidates) {
    if (/^CAS\d{10,}$/i.test(candidate)) continue;
    if (candidate.replace(/\D/g, "").length < 2) continue;
    return candidate;
  }
  return null;
}

function findCost(text: string): number | null {
  const labeled = labelValue(text, ["التكلفة", "السعر", "المبلغ", "cost", "price"]);
  const source = labeled ?? text;
  const match = normalizeDigits(source).match(/(\d+(?:[.,]\d+)?)\s*(?:جنيه|ج\.م|ج.م|egp|LE)/i);
  if (!match) return null;
  const value = Number(match[1].replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

function inferName(block: string, knownValues: string[]): string | null {
  const lines = block
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  for (const line of lines) {
    if (/[:：]/.test(line)) continue;
    if (extractPhone(line)) continue;
    if (knownValues.some((v) => v && normalizeArabic(line).includes(normalizeArabic(v)))) continue;
    if (ADDRESS_HINTS.some((h) => normalizeArabic(line).includes(normalizeArabic(h)))) continue;
    if (COMPLAINT_HINTS.some((h) => normalizeArabic(line).includes(normalizeArabic(h)))) continue;
    if (findDevice(line) || findBrand(line)) continue;
    if (/\d{3,}/.test(line)) continue;
    const words = line.split(/\s+/).filter(Boolean);
    if (words.length >= 2 && words.length <= 5) return line;
  }
  return null;
}

function inferAddress(block: string): string | null {
  const labeled = labelValue(block, ["العنوان", "عنوان", "address", "المنطقة", "المكان"]);
  if (labeled) return labeled;
  for (const line of block.split("\n")) {
    if (ADDRESS_HINTS.some((h) => normalizeArabic(line).includes(normalizeArabic(h)))) {
      return line.trim();
    }
  }
  return null;
}

function inferComplaint(block: string): string | null {
  const labeled = labelValue(block, ["العطل", "الشكوى", "المشكلة", "complaint", "problem", "الوصف"]);
  if (labeled) return labeled;
  for (const line of block.split("\n")) {
    if (COMPLAINT_HINTS.some((h) => normalizeArabic(line).includes(normalizeArabic(h)))) {
      return line.trim();
    }
  }
  return null;
}

function inferWarranty(block: string): string | null {
  const labeled = labelValue(block, ["الضمان", "حالة الضمان", "warranty", "warranty status"]);
  if (labeled) return labeled;
  const norm = normalizeArabic(block);
  if (norm.includes("خارج الضمان")) return "خارج الضمان";
  if (norm.includes("داخل الضمان")) return "داخل الضمان";
  if (norm.includes("الضمان منتهي") || norm.includes("ضمان منتهي")) return "منتهي";
  if (norm.includes("الضمان ساري") || norm.includes("ضمان ساري")) return "ساري";
  return null;
}

export function splitOrderBlocks(raw: string): string[] {
  let text = cleanText(raw);
  text = text
    .replace(/^بيانات تجريبية[^\n]*\n?(?:\s*(?:-{3,}|={3,})\s*\n?)?/i, "")
    .replace(/^(?:-{3,}|={3,})\s*\n?/, "")
    .trim();
  if (!text) return [];

  if (/(?:^|\n)\s*(?:-{3,}|={3,})\s*(?:\n|$)/m.test(text)) {
    return text
      .split(/\n\s*(?:-{3,}|={3,})\s*\n?/g)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  const explicit = text.split(/(?:^|\n)\s*طلب\s*(?:جديد|رقم)\s*[:：-]?\s*/gi);
  if (explicit.length > 1) {
    return explicit.map((s) => s.trim()).filter(Boolean);
  }

  const blocks = text
    .split(/\n\s*\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  const merged: string[] = [];
  for (const block of blocks) {
    const hasIdentity = Boolean(
      labelValue(block, ["الاسم", "اسم العميل", "العميل", "customer", "التليفون", "الهاتف", "الموبايل", "phone"]),
    );
    const hasPhone = Boolean(extractPhone(block));
    const startsNew = hasIdentity || hasPhone || merged.length === 0;
    if (startsNew) merged.push(block);
    else merged[merged.length - 1] += "\n" + block;
  }
  return merged;
}

export function parseOrderBlock(block: string): ParsedOrder {
  const erpOrderId = findErpOrderId(block);
  const customerName = directName(block);
  // نستخرج رقم التليفون من السطر المعنون أولًا، ثم من النص كله.
  const phone =
    validEgyptianPhone(findPhoneAfterLabel(block)) ??
    findValidPhone(block) ??
    validEgyptianPhone(extractPhone(directName(block) ?? ""));
  const address = inferAddress(block);
  const deviceType = findDevice(block) ?? labelValue(block, ["الجهاز", "نوع الجهاز", "device", "product"]);
  const brand = findBrand(block) ?? labelValue(block, ["الماركة", "العلامة التجارية", "brand"]);
  const model = findModel(block);
  const serial = findSerial(block);
  const serial2 = labelValue(block, ["السيريال 2", "الرقم المسلسل 2", "serial 2"]);
  const productionDate = labelValue(block, ["تاريخ الإنتاج", "تاريخ الانتاج", "production date", "صنع"]);
  const warrantyStatus = inferWarranty(block);
  const complaint = inferComplaint(block);
  const technician = labelValue(block, ["الفني", "التقني", "technician", "engineer"]);
  const parts = labelValue(block, ["قطع الغيار", "القطع", "spare parts", "parts"]);
  const cost = findCost(block);

  return {
    erpOrderId,
    customerName:
      customerName ??
      inferName(block, [phone, address, complaint, serial, model].filter(Boolean) as string[]),
    phone,
    address,
    deviceType,
    brand,
    model,
    serial,
    serial2,
    productionDate,
    warrantyStatus,
    complaint,
    technician,
    parts,
    cost,
    rawText: block,
  };
}

export function scoreOrder(order: ParsedOrder): OrderScore {
  const fields: Array<{ key: keyof ParsedOrder; label: string; weight: number }> = [
    { key: "erpOrderId", label: "رقم البلاغ (CAS)", weight: 0.13 },
    { key: "customerName", label: "اسم العميل", weight: 0.12 },
    { key: "phone", label: "رقم الهاتف", weight: 0.17 },
    { key: "address", label: "العنوان", weight: 0.08 },
    { key: "deviceType", label: "نوع الجهاز", weight: 0.08 },
    { key: "brand", label: "الماركة", weight: 0.07 },
    { key: "model", label: "الموديل", weight: 0.05 },
    { key: "serial", label: "الرقم المسلسل", weight: 0.15 },
    { key: "complaint", label: "وصف العطل", weight: 0.15 },
  ];

  let score = 0;
  const missing: string[] = [];
  for (const field of fields) {
    const value = order[field.key];
    if (value !== null && value !== undefined && String(value).trim() !== "") {
      score += field.weight;
    } else {
      missing.push(field.label);
    }
  }
  return { confidence: Math.round(score * 100) / 100, missing };
}

export async function detectConflicts(order: ParsedOrder): Promise<string[]> {
  const conflicts: string[] = [];
  const text = order.rawText;

  const phones = new Set(
    (normalizeDigits(text).match(/(?:\+20|0)1[0125]\d{8}/g) ?? []).map((p) =>
      p.replace(/^\+?20/, "0"),
    ),
  );
  if (phones.size > 1) conflicts.push("أكثر من رقم هاتف في نفس الطلب");

  const casNumbers = new Set(
    (normalizeDigits(text).match(/\bCAS\s*\d{10,}\b/gi) ?? []).map((c) =>
      c.replace(/\s+/g, "").toUpperCase(),
    ),
  );
  if (casNumbers.size > 1) conflicts.push("أكثر من رقم بلاغ CAS في نفس الطلب");

  const serialCandidates = (normalizeDigits(text).match(/\b[A-Z0-9-]{8,}\b/gi) ?? []).filter(
    (c) => {
      if (/^CAS\d{10,}$/i.test(c)) return false;
      if (order.erpOrderId && c.toUpperCase() === order.erpOrderId.toUpperCase()) return false;
      const digits = c.replace(/\D/g, "");
      return digits.length >= 4 && !/^0?1[0125]\d{8}$/.test(c);
    },
  );
  if (new Set(serialCandidates.map((s) => s.toUpperCase())).size > 1) {
    conflicts.push("أكثر من رقم مسلسل محتمل في نفس الطلب");
  }

  if (order.serial && order.serial.replace(/\D/g, "").length < 4) {
    conflicts.push("الرقم المسلسل قصير أو غير موثوق");
  }

  if (order.phone && !/^0?1[0125]\d{8}$/.test(order.phone.replace(/\D/g, ""))) {
    conflicts.push("رقم الهاتف غير مطابق للصيغة المصرية المعتادة");
  }

  if (order.serial) {
    const existing = await getOrderBySerial(order.serial);
    if (existing) conflicts.push(`الرقم المسلسل مستخدم بالفعل في طلب ${existing.customerName ?? existing.id}`);
  }

  return conflicts;
}

export function extractOrdersHeuristic(rawText: string): ParsedOrder[] {
  return splitOrderBlocks(rawText)
    .map(parseOrderBlock)
    .filter((order) => Boolean(order.customerName || order.phone || order.serial || order.complaint));
}

interface LLMOrderShape {
  erpOrderId?: string | null;
  customerName?: string | null;
  phone?: string | null;
  address?: string | null;
  deviceType?: string | null;
  brand?: string | null;
  model?: string | null;
  serial?: string | null;
  serial2?: string | null;
  productionDate?: string | null;
  warrantyStatus?: string | null;
  complaint?: string | null;
  technician?: string | null;
  parts?: string | null;
  cost?: number | string | null;
}

function mergeOrder(base: ParsedOrder, extra: LLMOrderShape): ParsedOrder {
  const pick = (current: string | null, next: string | null | undefined): string | null => {
    if (next === null || next === undefined) return current;
    const value = String(next).trim();
    return value ? value : current;
  };
  const pickCas = (current: string | null, next: string | null | undefined): string | null => {
    const value = pick(current, next);
    return value ? findErpOrderId(value) ?? value : null;
  };
  const pickSerial = (current: string | null, next: string | null | undefined): string | null => {
    const value = pick(current, next);
    if (!value) return null;
    const digits = value.replace(/\D/g, "");
    // لا نقبل رقم هاتف أو رقم بلاغ كسيريال.
    if (validEgyptianPhone(value)) return current;
    if (/^CAS\d{10,}$/i.test(value)) return current;
    if (digits.length < 4) return current;
    return value;
  };
  const cost =
    extra.cost === null || extra.cost === undefined
      ? base.cost
      : Number(String(extra.cost).replace(/[^\d.]/g, "")) || base.cost;

  return {
    ...base,
    erpOrderId: pickCas(base.erpOrderId, extra.erpOrderId),
    customerName: pick(base.customerName, extra.customerName),
    phone: validEgyptianPhone(pick(base.phone, extra.phone)),
    address: pick(base.address, extra.address),
    deviceType: pick(base.deviceType, extra.deviceType),
    brand: pick(base.brand, extra.brand),
    model: pick(base.model, extra.model),
    serial: pickSerial(base.serial, extra.serial),
    serial2: pickSerial(base.serial2, extra.serial2),
    productionDate: pick(base.productionDate, extra.productionDate),
    warrantyStatus: pick(base.warrantyStatus, extra.warrantyStatus),
    complaint: pick(base.complaint, extra.complaint),
    technician: pick(base.technician, extra.technician),
    parts: pick(base.parts, extra.parts),
    cost,
  };
}

/**
 * بعض الموديلات المجانية تلتف حول JSON بأقواس Markdown أو تضيف شرحًا قبله.
 * نحاول قراءة النص كما هو، ثم نستخرج أول كائن/مصفوفة JSON صالحة.
 */
function parseLooseJson(text: string): unknown {
  const trimmed = text.trim();
  const candidates = [trimmed];
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) candidates.push(fenced[1].trim());

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      // جرّب استخراج أول كائن أو مصفوفة.
    }
    const start = candidate.search(/[{[]/);
    if (start === -1) continue;
    const close = candidate[start] === "{" ? "}" : "]";
    const end = candidate.lastIndexOf(close);
    if (end <= start) continue;
    try {
      return JSON.parse(candidate.slice(start, end + 1));
    } catch {
      // انتقل للمرشح التالي.
    }
  }

  throw new Error("LLM did not return valid JSON");
}

export async function extractOrders(
  rawText: string,
  options: { agentId?: string; useLLM?: boolean; forceLLM?: boolean } = {},
): Promise<ParsedOrder[]> {
  const heuristic = extractOrdersHeuristic(rawText);
  const shouldRefine =
    options.useLLM !== false &&
    process.env.LLM_MOCK !== "true" &&
    (options.forceLLM === true ||
      heuristic.length === 0 ||
      heuristic.some((o) => scoreOrder(o).confidence < 0.85));

  if (!shouldRefine) return heuristic;

  const prompt = `استخرج بيانات أوامر الخدمة من النص التالي.
أرجع JSON فقط بالشكل:
{"orders":[{"erpOrderId":"","customerName":"","phone":"","address":"","deviceType":"","brand":"","model":"","serial":"","serial2":"","productionDate":"","warrantyStatus":"","complaint":"","technician":"","parts":"","cost":null}]}

قواعد:
- لا تخترع أي قيمة غير موجودة. اترك الحقل null.
- افصل بين الطلبات المتعددة.
- الأرقام العربية تُحوّل إلى إنجليزية.
- لا تضع رقم الهاتف في حقل السيريال.
- رقم البلاغ (erpOrderId) يبدأ بـ CAS متبوعًا بـ 10 أرقام على الأقل. لا تخلطه بالرقم المسلسل.

النص:
"""
${rawText.slice(0, 12000)}
"""`;

  try {
    const result = await callLLM({
      system:
        "أنت محلل بيانات أوامر خدمة صيانة. دقيق، لا تخترع بيانات، وتعيد JSON صالحًا فقط.",
      messages: [{ role: "user", content: prompt }],
      json: true,
      temperature: 0.1,
      agentId: options.agentId ?? null,
    });
    const parsed = parseLooseJson(result.text) as
      | { orders?: LLMOrderShape[] }
      | LLMOrderShape[];
    const list = Array.isArray(parsed) ? parsed : parsed.orders ?? [];
    if (!list.length) return heuristic;

    return list.map((item, index) => {
      const base =
        heuristic[index] ??
        parseOrderBlock(rawText) ?? {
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
          rawText,
        };
      return mergeOrder(base, item);
    });
  } catch (error) {
    console.warn("[extract] LLM refinement failed:", error);
    return heuristic;
  }
}

export function buildErpPayload(order: {
  id: string;
  orderRef: string | null;
  erpOrderId: string | null;
  customerName: string | null;
  phone: string | null;
  address: string | null;
  deviceType: string | null;
  brand: string | null;
  model: string | null;
  serial: string | null;
  serial2: string | null;
  productionDate: string | null;
  warrantyStatus: string | null;
  complaint: string | null;
  technician: string | null;
  parts: string | null;
  cost: number | null;
}): Record<string, unknown> {
  const warranty = order.warrantyStatus ?? "No Info";
  const date = order.productionDate ?? "No Date";
  const cas = order.erpOrderId ?? order.orderRef ?? "No CAS";
  const serial = order.serial ?? "No Serial";
  const brand = order.brand ?? "No Brand";
  const model = order.model ?? "No Model";

  // بناء السطر النصي المطلوب بالضبط من العربي ديف
  const rawLine = `OrderId: ${cas} | Serial: ${serial} | Brand: ${brand} | Model: ${model} | Status: ${warranty} | Date: ${date}`;

  return {
    rawLine, // السطر الأساسي الذي ستقرأه الإضافة
    orderId: cas,
    internalOrderId: order.id,
    customerName: order.customerName ?? "",
    phone: order.phone ?? "",
    address: order.address ?? "",
    brand: brand,
    product: order.deviceType ?? "",
    model: model,
    serial: serial,
    status: warranty,
    notes: order.complaint ?? "",
  };
}
