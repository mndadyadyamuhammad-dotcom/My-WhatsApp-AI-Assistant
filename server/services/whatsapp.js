import { HttpError } from '../http.js';

function graphUrl(apiVersion, path) {
  return `https://graph.facebook.com/${apiVersion}/${path}`;
}

function graphError(payload, status) {
  const error = payload?.error || {};
  const detail = error.error_user_msg || error.message || `HTTP ${status}`;
  const code = error.code ? ` (code ${error.code})` : '';
  return `WhatsApp API error: ${detail}${code}`;
}

async function graphRequest(url, { method = 'GET', accessToken, body, timeoutMs = 20000 } = {}) {
  if (!accessToken) throw new HttpError(503, 'WhatsApp access token is not configured.');
  let response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        authorization: `Bearer ${accessToken}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new HttpError(502, `Could not reach the WhatsApp Cloud API: ${error.message}`);
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new HttpError(502, graphError(payload, response.status));
  return payload;
}

/** Sends a text message through the official WhatsApp Cloud API. */
export async function sendTextMessage({ phoneNumberId, accessToken, apiVersion, to, body }) {
  if (!phoneNumberId || !accessToken) {
    throw new HttpError(503, 'WhatsApp Cloud API is not configured. Add your Phone Number ID and access token in Settings.');
  }
  if (!body || !String(body).trim()) throw new HttpError(400, 'Message body cannot be empty.');
  const payload = await graphRequest(graphUrl(apiVersion, `${phoneNumberId}/messages`), {
    method: 'POST',
    accessToken,
    body: {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: String(to).replace(/^\+/, ''),
      type: 'text',
      text: { preview_url: false, body: String(body) },
    },
  });
  return { waMessageId: payload?.messages?.[0]?.id || null, raw: payload };
}

/** Reads phone number metadata — also used as a real credential test. */
export async function fetchPhoneNumberInfo({ phoneNumberId, accessToken, apiVersion }) {
  const payload = await graphRequest(
    `${graphUrl(apiVersion, phoneNumberId)}?fields=display_phone_number,verified_name,quality_rating,platform_type`,
    { accessToken },
  );
  return {
    displayPhoneNumber: payload.display_phone_number || '',
    verifiedName: payload.verified_name || '',
    qualityRating: payload.quality_rating || '',
    platformType: payload.platform_type || '',
  };
}

export async function testWhatsApp({ phoneNumberId, accessToken, apiVersion }) {
  const startedAt = Date.now();
  const checkedAt = new Date().toISOString();
  try {
    const info = await fetchPhoneNumberInfo({ phoneNumberId, accessToken, apiVersion });
    return { ok: true, checkedAt, latencyMs: Date.now() - startedAt, ...info };
  } catch (error) {
    return { ok: false, checkedAt, latencyMs: Date.now() - startedAt, error: error.message };
  }
}

/** Normalises an inbound Cloud API message into our internal shape. */
export function parseInboundMessage(message, contacts) {
  const profile = contacts?.[0]?.profile || {};
  const type = message.type || 'unknown';
  let body = '';
  if (type === 'text') body = message.text?.body || '';
  else if (type === 'button') body = message.button?.text || '';
  else if (type === 'interactive') {
    body = message.interactive?.button_reply?.title || message.interactive?.list_reply?.title || '';
  } else if (type === 'image') body = message.image?.caption || '[image received]';
  else if (type === 'video') body = message.video?.caption || '[video received]';
  else if (type === 'document') body = message.document?.caption || '[document received]';
  else if (type === 'audio') body = '[voice message received]';
  else if (type === 'sticker') body = '[sticker received]';
  else if (type === 'location') body = '[location shared]';
  else body = `[${type} message received]`;

  return {
    waMessageId: message.id,
    from: String(message.from || '').replace(/^\+/, ''),
    name: profile.name || '',
    type,
    body,
    timestamp: message.timestamp ? new Date(Number(message.timestamp) * 1000).toISOString() : new Date().toISOString(),
  };
}
