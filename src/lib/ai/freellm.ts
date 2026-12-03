import { FreeLlmConfig } from './types';

function getFreeLlmConfig(): FreeLlmConfig {
  // نقرأ من البيئة أولاً، مع الاحتفاظ بالقيم الحالية كاحتياطي.
  const baseUrl = (
    process.env.FREE_LLM_BASE_URL ||
    process.env.FREELLM_BASE_URL ||
    'http://127.0.0.1:31415/v1'
  ).trim();
  const apiKey = (
    process.env.FREE_LLM_API_KEY ||
    process.env.FREELLM_API_KEY ||
    ''
  ).trim();
  const configuredTimeout = Number(process.env.FREE_LLM_TIMEOUT_MS || 30000);
  const timeoutMs = Number.isFinite(configuredTimeout) && configuredTimeout > 1000
    ? configuredTimeout
    : 30000;

  return {
    baseUrl: baseUrl.replace(/\/+$/, ''),
    apiKey,
    timeoutMs,
  };
}

// تم تعيين النموذج الاحتياطي لاستخدام 'auto' للتوجيه التلقائي
export const FALLBACK_MODEL = 'auto';

export interface FreeLlmRequest {
  model: string;
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  temperature?: number;
  max_tokens?: number;
  response_format?: { type: 'json_object' };
}

export interface FreeLlmResponse {
  choices: Array<{
    message: {
      content: string;
      role: string;
    };
    finish_reason: string;
  }>;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
  model: string;
}

export async function callFreeLlm(
  request: FreeLlmRequest,
  config?: FreeLlmConfig
): Promise<FreeLlmResponse> {
  const cfg = config ?? getFreeLlmConfig();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (cfg.apiKey) {
      headers.Authorization = `Bearer ${cfg.apiKey}`;
    }

    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify(request),
    });

    if (!res.ok) {
      const errorText = await res.text().catch(() => '');
      throw new Error(`FreeLLM HTTP ${res.status}: ${errorText || res.statusText}`);
    }

    const data = (await res.json()) as FreeLlmResponse;
    return data;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * يزيل أي مقاطع تفكير داخلي أو مقدمات آلية قد يخرجها النموذج
 */
export function sanitizeModelOutput(rawText: string): string {
  const cleaned = String(rawText ?? '')
    .replace(/<\|[^|]{0,60}\|>/g, '')
    .replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '')
    .replace(/<analysis>[\s\S]*?<\/analysis>/gi, '')
    .replace(/```(?:thought|thinking|reasoning|تحليل)[\s\S]*?```/gi, '')
    .replace(/^\s*(?:Thinking Process|Thought|Reasoning|Internal Monologue)[\s\S]*?(?=\n\n|\n[A-Z]|\n[أ-ي]|$)/gmi, '')
    .replace(/^\s*(?:We need answer|Let me |I should |Rule \d+|Okay, |Alright, )/gmi, '')
    .trim();

  // إزالة الأسطر التي تبدو كتعليمات نظام أو تحليل داخلي
  const lines = cleaned.split('\n');
  const filteredLines = lines.filter((line) => {
    const t = line.trim();
    if (!t) return true;
    const lower = t.toLowerCase();
    if (
      /^(thinking process|we need answer|let'?s (analyze|think)|i should|rule \d+|okay,|alright,|note:|draft:)/i.test(lower)
    ) {
      return false;
    }
    return true;
  });

  // لا نعيد رداً افتراضياً هنا حتى يستطيع المستدعي اكتشاف الرد الفارغ
  // ويجرّب موديلاً احتياطياً أو رداً آمناً بدلاً من تمرير نص عام.
  return filteredLines.join('\n').trim();
}

/**
 * يكتشف الرسائل القصيرة/الاختبارية للتعامل معها بنبرة طبيعية مختصرة
 */
export function isShortProbeMessage(text: string): boolean {
  const normalized = text.trim().toLowerCase();
  const shortProbes = [
    'تجربة', 'اختبار', 'test', 'hi', 'hello', 'hey', 'اهلا', 'أهلا', 'تمام', 'أهلاً',
    'مرحبا', 'مرحباً', 'هلا', 'hi there', 'كيفك', 'اخبارك', 'ニュース'
  ];
  return shortProbes.some(p => normalized === p || normalized.startsWith(p + ' '));
}

export async function callFreeLlmWithFallback(
  primaryModel: string,
  fallbackModel: string | undefined,
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  options?: {
    temperature?: number;
    responseFormatJson?: boolean;
    maxTokens?: number;
    timeoutMs?: number;
  },
): Promise<{ content: string; modelUsed: string; usedFallback: boolean }> {
  const baseConfig = getFreeLlmConfig();
  const config: FreeLlmConfig = options?.timeoutMs
    ? { ...baseConfig, timeoutMs: options.timeoutMs }
    : baseConfig;
  const temperature = options?.temperature ?? 0.45;
  const primary = (primaryModel || 'auto').trim();

  const requestBase: FreeLlmRequest = {
    model: primary,
    messages,
    temperature,
    max_tokens: options?.maxTokens ?? 900,
  };

  if (options?.responseFormatJson) {
    requestBase.response_format = { type: 'json_object' };
  }

  try {
    const response = await callFreeLlm(requestBase, config);
    const rawContent = response.choices[0]?.message?.content?.trim() ?? '';
    const content = sanitizeModelOutput(rawContent);
    if (!content) {
      throw new Error('FreeLLM returned empty response content after sanitization');
    }
    return {
      content,
      modelUsed: primary,
      usedFallback: false,
    };
  } catch (primaryError) {
    const fallback = (fallbackModel || '').trim();
    // موديل الاحتياطي 'auto' مسموح به فعلياً (كان يُستثنى بالخطأ قبل كده).
    if (!fallback || fallback === primary) {
      throw primaryError;
    }

    const fallbackRequest: FreeLlmRequest = {
      ...requestBase,
      model: fallback,
    };

    try {
      const response = await callFreeLlm(fallbackRequest, config);
      const rawContent = response.choices[0]?.message?.content?.trim() ?? '';
      const content = sanitizeModelOutput(rawContent);
      if (!content) {
        throw new Error('FreeLLM fallback returned empty response content after sanitization');
      }
      return {
        content,
        modelUsed: fallback,
        usedFallback: true,
      };
    } catch (fallbackError) {
      const primaryMessage =
        primaryError instanceof Error ? primaryError.message : String(primaryError);
      const fallbackMessage =
        fallbackError instanceof Error ? fallbackError.message : String(fallbackError);
      throw new Error(
        `FreeLLM failed (primary: ${primaryMessage}; fallback: ${fallbackMessage})`,
      );
    }
  }
}

export function isFreeLlmAvailable(): boolean {
  const config = getFreeLlmConfig();
  return Boolean(config.baseUrl);
}

export function getFreeLlmBaseUrl(): string {
  return getFreeLlmConfig().baseUrl;
}