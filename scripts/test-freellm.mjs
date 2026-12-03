/**
 * Diagnostic: checks which FreeLLMAPI model returns clean Arabic output.
 * Usage:
 *   FREELLM_API_KEY=... node scripts/test-freellm.mjs auto gemini-2.5-flash
 */
const base = (process.env.FREELLM_BASE_URL || "http://127.0.0.1:31415/v1").replace(/\/+$/, "");
const key = process.env.FREELLM_API_KEY;

if (!key) {
  console.error("FREELLM_API_KEY is not set");
  process.exit(1);
}

const models = process.argv.slice(2);
if (!models.length) models.push("auto");

for (const model of models) {
  const started = Date.now();
  try {
    const response = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: "user",
            content: "اكتب جملة واحدة قصيرة بالعربية المصرية عن تجهيز طلب صيانة.",
          },
        ],
        max_tokens: 200,
        temperature: 0.3,
      }),
      signal: AbortSignal.timeout(60_000),
    });

    const data = await response.json();
    const message = data.choices?.[0]?.message ?? {};
    console.log(
      JSON.stringify({
        requested: model,
        status: response.status,
        routedModel: data.model,
        ms: Date.now() - started,
        content: String(message.content ?? "").slice(0, 300),
        reasoning: String(message.reasoning_content ?? "").slice(0, 120),
        usage: data.usage,
        error: data.error?.message,
      }),
    );
  } catch (error) {
    console.log(
      JSON.stringify({ requested: model, error: String(error?.message || error), ms: Date.now() - started }),
    );
  }
}
