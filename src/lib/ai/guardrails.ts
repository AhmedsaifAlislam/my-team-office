import type { StructuredAgentResponse } from './types';
import { cleanMarkdownArtifacts } from '../chat/cleanMarkdown';

/**
 * حماية مخرجات النماذج الضعيفة.
 * الهدف: أي موديل (حتى لو صغير/ضعيف) ما يقدرش يخرّب المحادثة أو يعرض رموز خام
 * أو يرد بلغة غلط أو يكرر نفسه أو يهرّب تعليمات النظام.
 */

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF]/g;
const SPECIAL_TOKENS = /<\|[^|]{0,60}\|>|<\/?(?:im_start|im_end|s|eot_id|start_header_id|end_header_id|endoftext)>/gi;

const REFUSAL_RE =
  /(?:^|\n)\s*(?:عذرًا|عذرا|آسف|أنا آسف|للأسف)?[،,]?\s*(?:لا أستطيع|لا يمكنني|لا أقدر|كمساعد|كنموذج لغوي|as an ai|i cannot|i can't|i'm sorry|i am sorry)/i;

const ACTION_CLAIM_RE =
  /(?:^|\n)\s*(?:تم|قمت|أتممت|أنجزت|عملت|نفذت)\s+(?:تعديل|حذف|إنشاء|إضافة|إرسال|حقن|نشر|تشغيل|رفع|تحديث|تغيير)/;

const LEAK_LINE =
  /^\s*(?:#{0,6}\s*)?(?:system|assistant|user|prompt|instruction)\s*[:：]/i;
const LEAK_LINE_AR =
  /^\s*[-—•*]?\s*(?:قواعد إلزامية|تعليمات النظام|تعليمات صارمة|شخصيتك|زاويتك|أسلوب الدور|برومبت)[^:\n]{0,50}[:：]/;
const LEAK_INTRO = /^\s*أنت\s+"?[^"\n]{1,60}"?\s+(?:في فريق|موظف|وكيل)/;
const LEAK_RULE_LINE = /^\s*(?:\d+[.)]|[-*•])\s+/;

export function normalizeUserInput(raw: unknown, maxChars = 4000): string {
  const value = typeof raw === 'string' ? raw : raw == null ? '' : String(raw);
  return value
    .replace(ZERO_WIDTH, '')
    .replace(CONTROL_CHARS, ' ')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, Math.max(1, maxChars));
}

export function clipText(raw: unknown, maxChars: number): string {
  const text = typeof raw === 'string' ? raw : raw == null ? '' : String(raw);
  if (text.length <= maxChars) return text;
  const slice = text.slice(0, maxChars);
  const lastBreak = Math.max(
    slice.lastIndexOf('\n'),
    slice.lastIndexOf('. '),
    slice.lastIndexOf('؟'),
    slice.lastIndexOf('!'),
  );
  if (lastBreak > maxChars * 0.6) return slice.slice(0, lastBreak + 1).trim();
  const lastSpace = slice.lastIndexOf(' ');
  return `${(lastSpace > maxChars * 0.7 ? slice.slice(0, lastSpace) : slice).trim()}…`;
}

function stripSpecialTokens(text: string): string {
  return text.replace(SPECIAL_TOKENS, '');
}

function stripThinking(text: string): string {
  return text
    .replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '')
    .replace(/<analysis>[\s\S]*?<\/analysis>/gi, '')
    .replace(/```(?:thinking|thought|reasoning|تحليل)\s*[\s\S]*?```/gi, '')
    .replace(
      /^\s*(?:Thinking Process|Thought|Reasoning|Internal Monologue|التفكير|التحليل)\s*:[\s\S]*?(?=\n\n|$)/i,
      '',
    )
    .replace(/^\s*(?:We need answer|Let me |I should |Rule \d+|Okay, |Alright, )/gmi, '');
}

function stripCodeFences(text: string): string {
  return text
    .replace(/```[a-zA-Z0-9_-]*\s*\n?([\s\S]*?)```/g, '$1')
    .replace(/^\s*```[a-zA-Z0-9_-]*\s*/g, '')
    .replace(/\s*```\s*$/g, '');
}

function stripLeakLines(text: string): string {
  const kept: string[] = [];
  let insideLeakBlock = false;

  for (const line of text.split('\n')) {
    const trimmed = line.trim();

    if (!trimmed) {
      insideLeakBlock = false;
      kept.push(line);
      continue;
    }

    const isLeakHeader =
      LEAK_LINE.test(trimmed) || LEAK_LINE_AR.test(trimmed) || LEAK_INTRO.test(trimmed);

    if (isLeakHeader) {
      // نتخطى عنوان التعليمات وكل أسطر القواعد المرقّمة التي تليه.
      insideLeakBlock = true;
      continue;
    }

    if (insideLeakBlock) {
      if (LEAK_RULE_LINE.test(trimmed)) continue;
      insideLeakBlock = false;
    }

    kept.push(line);
  }

  return kept.join('\n');
}

function stripMetaPrefix(text: string): string {
  return text
    .trimStart()
    .replace(
      /^(?:الرد|الإجابة|الرد النهائي|الرد المقترح|Final answer|Answer|Assistant|المساعد)\s*[:：]\s*/i,
      '',
    )
    .replace(/^(?:بالتأكيد|بالطبع|طبعًا|طبعا)[،,]\s*(?:إليك|هذا|دي|هي)\s*/i, '')
    .replace(/^(?:حسناً|حسنا|أوكي|okay|ok)[،,]\s*/i, '')
    .trimStart();
}

function stripWrappingQuotes(text: string): string {
  const pairs: Array<[string, string]> = [
    ['"', '"'],
    ["'", "'"],
    ['“', '”'],
    ['«', '»'],
    ['`', '`'],
  ];
  for (const [open, close] of pairs) {
    if (text.startsWith(open) && text.endsWith(close) && text.length > 2) {
      return text.slice(1, -1).trim();
    }
  }
  return text;
}

export function containsPromptLeak(text: string): boolean {
  return /(?:قواعد إلزامية|تعليمات النظام|system prompt|أنت\s+"?[^"\n]{1,60}"?\s+في فريق)/i.test(
    text,
  );
}

function isMostlyLatin(text: string): boolean {
  const arabic = (text.match(/[\u0600-\u06FF]/g) || []).length;
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  if (arabic === 0 && latin >= 12) return true;
  return latin > 40 && latin > arabic * 4;
}

function isJsonOnly(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 4) return false;
  const looksObject = trimmed.startsWith('{') && trimmed.endsWith('}');
  const looksArray = trimmed.startsWith('[') && trimmed.endsWith(']');
  if (!looksObject && !looksArray) return false;
  return trimmed.includes(':') || looksArray;
}

function isRepetitive(text: string): boolean {
  if (/(.)\1{7,}/u.test(text)) return true;
  const words = text
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word.length > 1);
  if (words.length < 10) return false;
  const counts = new Map<string, number>();
  for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
  let max = 0;
  for (const count of counts.values()) max = Math.max(max, count);
  return max / words.length > 0.4;
}

function normalizeForCompare(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .trim();
}

export function isDegenerateReply(text: string, userText = ''): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length < 2) return true;
  if (!/[\u0600-\u06FFA-Za-z0-9]/.test(trimmed)) return true;
  if (isJsonOnly(trimmed)) return true;
  if (containsPromptLeak(trimmed)) return true;
  if (isMostlyLatin(trimmed)) return true;
  if (isRepetitive(trimmed)) return true;
  if (REFUSAL_RE.test(trimmed) && trimmed.length < 240) return true;

  const normalized = normalizeForCompare(trimmed);
  const userNormalized = normalizeForCompare(userText);
  if (userNormalized.length >= 4 && normalized === userNormalized) return true;
  if (
    userNormalized.length >= 16 &&
    normalized.includes(userNormalized) &&
    normalized.length < userNormalized.length * 2
  ) {
    return true;
  }
  return false;
}

export function cleanReply(raw: unknown, opts?: { maxChars?: number }): string {
  if (raw == null) return '';
  const maxChars = opts?.maxChars ?? 1600;
  let text = String(raw);
  text = stripSpecialTokens(text);
  text = stripThinking(text);
  text = text.replace(/\r\n?/g, '\n');
  text = stripCodeFences(text);
  text = stripLeakLines(text);
  text = stripMetaPrefix(text);
  text = cleanMarkdownArtifacts(text);
  text = text.replace(/[*`]+/g, '');
  text = text.replace(ZERO_WIDTH, '').replace(CONTROL_CHARS, ' ');
  text = text
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  text = stripWrappingQuotes(text);
  return clipText(text, maxChars).trim();
}

export function cleanStructuredOutput(raw: unknown): string {
  let text = String(raw ?? '');
  text = stripSpecialTokens(text);
  text = stripThinking(text);
  text = text.replace(/^\uFEFF/, '').trim();
  text = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return text.slice(0, 6000);
}

export type FallbackReason = 'offline' | 'weak' | 'empty' | 'error';

export function buildFallbackReply(
  agentName: string,
  reason: FallbackReason = 'weak',
): string {
  const name = (agentName || '').trim() || 'الفريق';
  switch (reason) {
    case 'offline':
      return `أنا ${name}. خدمة الموديل مش متاحة دلوقتي، ورسالتك محفوظة. جرّب تبعتها تاني بعد لحظات.`;
    case 'empty':
      return `أنا ${name}. مفيش رد واضح وصلني من الموديل. اكتبلي المطلوب في سطر واحد وأنا أرد عليك.`;
    case 'error':
      return `أنا ${name}. حصلت مشكلة مؤقتة أثناء تجهيز الرد. رسالتك محفوظة، جرّب تاني بعد لحظات.`;
    default:
      return `أنا ${name}. وصلتني رسالتك. عشان أرد بدقة، اكتبلي المطلوب في سطر واحد: إيه اللي تحب نبدأ بيه؟`;
  }
}

export function appendActionCaveat(text: string, canMutate: boolean): string {
  if (canMutate || !ACTION_CLAIM_RE.test(text)) return text;
  return `ملاحظة: أنا لا أنفّذ إجراءات مباشرة من هنا، لكن ده المقترح:\n${text}`;
}

function repairJson(input: string): string {
  return input
    .replace(/^\uFEFF/, '')
    .replace(/[“”]/g, '"')
    .replace(/,\s*([}\]])/g, '$1')
    .replace(/\bTrue\b/g, 'true')
    .replace(/\bFalse\b/g, 'false')
    .replace(/\bNone\b/g, 'null');
}

export function extractJsonObject(raw: unknown): Record<string, unknown> | null {
  const text = cleanStructuredOutput(raw);
  const start = text.indexOf('{');
  if (start < 0) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;
  let end = -1;

  for (let i = start; i < text.length; i += 1) {
    const char = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }

  if (end < 0) return null;
  const candidate = text.slice(start, end + 1);

  for (const attempt of [candidate, repairJson(candidate)]) {
    try {
      const parsed = JSON.parse(attempt);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // جرّب الصيغة التالية
    }
  }
  return null;
}

export function coerceStructuredResponse(
  value: unknown,
  fallbackText = '',
): StructuredAgentResponse | null {
  const obj =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};

  const pickString = (...keys: string[]): string => {
    for (const key of keys) {
      const candidate = obj[key];
      if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
      if (typeof candidate === 'number') return String(candidate);
    }
    return '';
  };

  const summary = pickString('summary', 'ملخص', 'الملخص');
  const critique = pickString('critique', 'criticism', 'نقد', 'النقد');
  const proposal = pickString('proposal', 'suggestion', 'اقتراح', 'الاقتراح');

  const rawConfidence = obj.confidence ?? obj['ثقة'] ?? obj['الثقة'];
  let confidence = Number(rawConfidence);
  if (!Number.isFinite(confidence)) confidence = 50;
  confidence = Math.max(0, Math.min(100, Math.round(confidence)));

  let risks: string[] = [];
  const rawRisks = obj.risks ?? obj['مخاطر'] ?? obj['المخاطر'];
  if (Array.isArray(rawRisks)) {
    risks = rawRisks
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .map((item) => item.trim())
      .slice(0, 6);
  } else if (typeof rawRisks === 'string' && rawRisks.trim()) {
    risks = [rawRisks.trim()];
  }

  if (!summary && !critique && !proposal) {
    const fallback = cleanReply(fallbackText, { maxChars: 600 });
    if (!fallback) return null;
    return {
      summary: 'رد غير منظم من النموذج',
      critique: '',
      proposal: fallback,
      confidence: 25,
      risks: ['رد غير منظم'],
    };
  }

  return {
    summary: summary || 'ملخص غير متاح',
    critique,
    proposal: proposal || summary || 'اقتراح غير متاح',
    confidence,
    risks,
  };
}
