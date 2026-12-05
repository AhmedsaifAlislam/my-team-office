import { addUsage } from "@/db";

export interface LLMMessage {
  role: "user" | "assistant";
  content: string;
}

export interface LLMOptions {
  system?: string;
  messages: LLMMessage[];
  json?: boolean;
  temperature?: number;
  maxTokens?: number;
  agentId?: string | null;
}

export interface LLMResult {
  text: string;
  model: string;
  provider: "freellm" | "gemini" | "ollama" | "mock";
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
}

const GEMINI_INPUT_COST = 0.1 / 1_000_000;
const GEMINI_OUTPUT_COST = 0.4 / 1_000_000;

function freeLLMBaseUrl(): string {
  return (process.env.FREELLM_BASE_URL || "http://127.0.0.1:31415/v1").replace(/\/+$/, "");
}

function freeLLMKey(): string | undefined {
  const key = process.env.FREELLM_API_KEY?.trim();
  return key ? key : undefined;
}

function freeLLMModel(): string {
  return process.env.FREELLM_MODEL?.trim() || "free-router";
}

/**
 * بعض الموديلات المجانية ترجع تفكيرها داخل content.
 * نزيل المقدمة ونبقي الإجابة النهائية.
 */
function cleanModelText(text: string): string {
  let out = text.trim();
  if (!out) return out;

  // لو الموديل كتب «الإجابة النهائية:» نأخذ ما بعدها فقط.
  const finalMatch = out.match(
    /(?:final answer|الإجابة النهائية|الإجابة|الرد النهائي|الرد)\s*[:：]\s*([\s\S]+)$/i,
  );
  if (finalMatch?.[1]?.trim()) out = finalMatch[1].trim();

  // كتل التفكير في البداية: نأخذ آخر فقرة غير مرقّمة.
  if (/^(thinking process|reasoning|analysis|تحليل|التفكير)\s*:/i.test(out)) {
    const parts = out
      .split(/\n{2,}/)
      .map((part) => part.trim())
      .filter(Boolean);
    const candidate = [...parts]
      .reverse()
      .find((part) => part.length >= 20 && !/^\d+[.)]\s/.test(part));
    out = candidate ?? parts[parts.length - 1] ?? out;
  }

  return out.trim();
}

function geminiKey(): string | undefined {
  const key = process.env.GEMINI_API_KEY?.trim();
  return key ? key : undefined;
}

function geminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || "gemini-2.0-flash";
}

function ollamaUrl(): string {
  return (process.env.OLLAMA_URL || "http://localhost:11434").replace(/\/+$/, "");
}

function ollamaModel(): string {
  return process.env.OLLAMA_MODEL?.trim() || "qwen2.5:7b";
}

function mockReply(opts: LLMOptions): LLMResult {
  if (opts.json) {
    return {
      text: "{}",
      model: "mock",
      provider: "mock",
      promptTokens: 0,
      completionTokens: 0,
      costUsd: 0,
    };
  }
  return {
    text:
      "أنا شغال حاليًا في وضع المحاكاة (Mock) — مفيش اتصال بـ FreeLLMAPI أو Gemini أو Ollama. " +
      "راجع الإعدادات في `.env.local` أو شغّل FreeLLMAPI، وبعدها هقدر أرد عليك بتحليل حقيقي.",
    model: "mock",
    provider: "mock",
    promptTokens: 0,
    completionTokens: 0,
    costUsd: 0,
  };
}

async function callFreeLLM(opts: LLMOptions): Promise<LLMResult> {
  const key = freeLLMKey();
  if (!key) throw new Error("FREELLM_API_KEY is not configured");

  const model = freeLLMModel();
  const messages = [
    ...(opts.system ? [{ role: "system", content: opts.system }] : []),
    ...opts.messages.map((m) => ({ role: m.role, content: m.content })),
  ];

  const body: Record<string, unknown> = {
    model,
    messages,
    temperature: opts.temperature ?? 0.3,
    max_tokens: opts.maxTokens ?? 2048,
    stream: false,
  };
  // لا نفرض response_format: بعض مسارات FreeLLM المجانية لا تدعمه وترفض الطلب.
  // البرومبت يطلب JSON صراحة، وparseLooseJson يتعامل مع السياجات والشرح.

  const response = await fetch(`${freeLLMBaseUrl()}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(90_000),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`FreeLLM ${response.status}: ${text.slice(0, 400)}`);
  }

  const data = (await response.json()) as {
    model?: string;
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
  };

  const text = (data.choices?.[0]?.message?.content ?? "").trim();
  const promptTokens = data.usage?.prompt_tokens ?? 0;
  const completionTokens = data.usage?.completion_tokens ?? 0;
  const costUsd = typeof data.usage?.cost === "number" ? data.usage.cost : 0;
  const routedModel = data.model || model;

  await addUsage({
    agentId: opts.agentId ?? null,
    model: `freellm:${routedModel}`,
    promptTokens,
    completionTokens,
    costUsd,
  });

  return {
    text,
    model: routedModel,
    provider: "freellm",
    promptTokens,
    completionTokens,
    costUsd,
  };
}

async function callGemini(opts: LLMOptions): Promise<LLMResult> {
  const key = geminiKey();
  if (!key) throw new Error("GEMINI_API_KEY is not configured");
  const model = geminiModel();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model,
  )}:generateContent?key=${encodeURIComponent(key)}`;

  const contents = opts.messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));

  const body: Record<string, unknown> = {
    contents,
    generationConfig: {
      temperature: opts.temperature ?? 0.3,
      maxOutputTokens: opts.maxTokens ?? 2048,
      ...(opts.json ? { responseMimeType: "application/json" } : {}),
    },
  };
  if (opts.system) {
    body.systemInstruction = { parts: [{ text: opts.system }] };
  }

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Gemini ${response.status}: ${text.slice(0, 400)}`);
  }

  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    usageMetadata?: {
      promptTokenCount?: number;
      candidatesTokenCount?: number;
    };
  };

  const text =
    data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  const promptTokens = data.usageMetadata?.promptTokenCount ?? 0;
  const completionTokens = data.usageMetadata?.candidatesTokenCount ?? 0;
  const costUsd = promptTokens * GEMINI_INPUT_COST + completionTokens * GEMINI_OUTPUT_COST;

  await addUsage({
    agentId: opts.agentId ?? null,
    model: `gemini:${model}`,
    promptTokens,
    completionTokens,
    costUsd,
  });

  return { text, model, provider: "gemini", promptTokens, completionTokens, costUsd };
}

async function callOllama(opts: LLMOptions): Promise<LLMResult> {
  const model = ollamaModel();
  const messages = [
    ...(opts.system ? [{ role: "system", content: opts.system }] : []),
    ...opts.messages.map((m) => ({ role: m.role, content: m.content })),
  ];

  const response = await fetch(`${ollamaUrl()}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages,
      stream: false,
      ...(opts.json ? { format: "json" } : {}),
      options: {
        temperature: opts.temperature ?? 0.3,
        num_predict: opts.maxTokens ?? 2048,
      },
    }),
    signal: AbortSignal.timeout(60_000),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Ollama ${response.status}: ${text.slice(0, 300)}`);
  }

  const data = (await response.json()) as {
    message?: { content?: string };
    prompt_eval_count?: number;
    eval_count?: number;
  };
  const text = data.message?.content ?? "";
  const promptTokens = data.prompt_eval_count ?? 0;
  const completionTokens = data.eval_count ?? 0;

  await addUsage({
    agentId: opts.agentId ?? null,
    model: `ollama:${model}`,
    promptTokens,
    completionTokens,
    costUsd: 0,
  });

  return {
    text,
    model,
    provider: "ollama",
    promptTokens,
    completionTokens,
    costUsd: 0,
  };
}

export async function callLLM(opts: LLMOptions): Promise<LLMResult> {
  const finish = (result: LLMResult): LLMResult => {
    if (!opts.json) result.text = cleanModelText(result.text);
    return result;
  };

  if (process.env.LLM_MOCK === "true") return finish(mockReply(opts));

  if (freeLLMKey()) {
    try {
      return finish(await callFreeLLM(opts));
    } catch (error) {
      console.warn("[llm] FreeLLM failed, falling back:", error);
    }
  }

  if (geminiKey()) {
    try {
      return finish(await callGemini(opts));
    } catch (error) {
      console.warn("[llm] Gemini failed, falling back:", error);
    }
  }

  try {
    return finish(await callOllama(opts));
  } catch (error) {
    console.warn("[llm] Ollama failed, falling back to mock:", error);
  }

  return finish(mockReply(opts));
}

async function probeFreeLLM(): Promise<{ reachable: boolean; models: number }> {
  const key = freeLLMKey();
  if (!key) return { reachable: false, models: 0 };
  try {
    const response = await fetch(`${freeLLMBaseUrl()}/models`, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) return { reachable: false, models: 0 };
    const data = (await response.json()) as { data?: unknown[] };
    return { reachable: true, models: Array.isArray(data.data) ? data.data.length : 0 };
  } catch {
    return { reachable: false, models: 0 };
  }
}

async function probeOllama(): Promise<{ reachable: boolean; models: string[] }> {
  try {
    const response = await fetch(`${ollamaUrl()}/api/tags`, {
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) return { reachable: false, models: [] };
    const data = (await response.json()) as { models?: Array<{ name?: string }> };
    return {
      reachable: true,
      models: (data.models ?? []).map((m) => m.name ?? "").filter(Boolean),
    };
  } catch {
    return { reachable: false, models: [] };
  }
}

export async function getModelStatus(): Promise<{
  freellm: {
    configured: boolean;
    reachable: boolean;
    baseUrl: string;
    model: string;
    modelCount: number;
  };
  gemini: { configured: boolean; model: string };
  ollama: { reachable: boolean; url: string; models: string[] };
  mode: "freellm" | "gemini" | "ollama" | "mock";
}> {
  const freeConfigured = Boolean(freeLLMKey());
  const geminiConfigured = Boolean(geminiKey());

  const [free, ollama] = await Promise.all([probeFreeLLM(), probeOllama()]);

  const mode =
    process.env.LLM_MOCK === "true"
      ? "mock"
      : freeConfigured
        ? "freellm"
        : geminiConfigured
          ? "gemini"
          : ollama.reachable
            ? "ollama"
            : "mock";

  return {
    freellm: {
      configured: freeConfigured,
      reachable: free.reachable,
      baseUrl: freeLLMBaseUrl(),
      model: freeLLMModel(),
      modelCount: free.models,
    },
    gemini: { configured: geminiConfigured, model: geminiModel() },
    ollama: { reachable: ollama.reachable, url: ollamaUrl(), models: ollama.models },
    mode,
  };
}
