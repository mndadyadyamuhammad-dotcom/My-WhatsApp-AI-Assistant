import { HttpError } from '../http.js';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

function mapStatus(status) {
  if (status === 429) return 429;
  if (status === 401 || status === 403) return 502;
  if (status === 400) return 502;
  return 502;
}

function extractText(payload) {
  const parts = payload?.candidates?.[0]?.content?.parts || [];
  return parts
    .map((part) => part?.text)
    .filter(Boolean)
    .join('\n')
    .trim();
}

/**
 * Calls the official Gemini generateContent endpoint. The API key never leaves
 * the server; failures surface as real errors instead of fabricated replies.
 */
export async function generateReply({
  apiKey,
  model,
  systemPrompt,
  history = [],
  temperature = 0.7,
  maxOutputTokens = 600,
  timeoutMs = 30000,
}) {
  if (!apiKey) {
    throw new HttpError(503, 'Gemini API key is not configured. Add it in Settings → Integrations.');
  }
  if (!model) {
    throw new HttpError(503, 'Gemini model is not configured.');
  }
  const contents = history
    .filter((entry) => entry && entry.text)
    .map((entry) => ({
      role: entry.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(entry.text) }],
    }));
  if (!contents.length) throw new HttpError(400, 'No conversation content to send to Gemini.');

  const body = {
    contents,
    generationConfig: {
      temperature,
      maxOutputTokens,
      topP: 0.95,
    },
  };
  if (systemPrompt) {
    body.systemInstruction = { role: 'system', parts: [{ text: systemPrompt }] };
  }

  let response;
  try {
    response = await fetch(`${API_BASE}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new HttpError(502, `Could not reach Gemini: ${error.message}`);
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = payload?.error?.message || `HTTP ${response.status}`;
    throw new HttpError(mapStatus(response.status), `Gemini request failed: ${detail}`);
  }

  const text = extractText(payload);
  if (!text) {
    const reason = payload?.candidates?.[0]?.finishReason;
    const blocked = payload?.promptFeedback?.blockReason;
    throw new HttpError(
      502,
      `Gemini returned no text${reason ? ` (finish reason: ${reason})` : ''}${blocked ? ` (blocked: ${blocked})` : ''}.`,
    );
  }

  return {
    text,
    model,
    usage: payload.usageMetadata || null,
    tokens: payload.usageMetadata?.totalTokenCount ?? null,
  };
}

/** Real connectivity test — used before the UI claims Gemini is connected. */
export async function testGemini({ apiKey, model }) {
  const startedAt = Date.now();
  const checkedAt = new Date().toISOString();
  try {
    const result = await generateReply({
      apiKey,
      model,
      systemPrompt: 'You are a connectivity test. Answer with exactly one word.',
      history: [{ role: 'user', text: 'Reply with the single word: connected' }],
      temperature: 0,
      maxOutputTokens: 32,
      timeoutMs: 20000,
    });
    return {
      ok: true,
      checkedAt,
      model,
      latencyMs: Date.now() - startedAt,
      sample: result.text.slice(0, 120),
    };
  } catch (error) {
    return {
      ok: false,
      checkedAt,
      model,
      latencyMs: Date.now() - startedAt,
      error: error.message,
    };
  }
}
