const CSRF_HEADER = { 'x-appjet-csrf': '1' };

export class ApiError extends Error {
  constructor(message, status, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

async function request(path, { method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', ...CSRF_HEADER },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Network error — check your connection and try again.', 0);
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(payload?.error?.message || `Request failed (${response.status})`, response.status, payload?.error?.details);
  }
  return payload;
}

export const api = {
  session: () => request('/api/auth/me'),
  setup: (body) => request('/api/auth/setup', { method: 'POST', body }),
  login: (body) => request('/api/auth/login', { method: 'POST', body }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),
  changePassword: (body) => request('/api/auth/password', { method: 'POST', body }),
  admins: () => request('/api/auth/admins'),
  createAdmin: (body) => request('/api/auth/admins', { method: 'POST', body }),
  deleteAdmin: (id) => request(`/api/auth/admins/${id}`, { method: 'DELETE' }),

  dashboard: () => request('/api/dashboard'),
  chat: (body) => request('/api/chat', { method: 'POST', body }),

  contacts: (search = '') => request(`/api/contacts${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  contact: (id) => request(`/api/contacts/${id}`),
  createContact: (body) => request('/api/contacts', { method: 'POST', body }),
  updateContact: (id, body) => request(`/api/contacts/${id}`, { method: 'PUT', body }),
  deleteContact: (id) => request(`/api/contacts/${id}`, { method: 'DELETE' }),

  conversations: (search = '') => request(`/api/conversations${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  conversation: (id) => request(`/api/conversations/${id}`),
  updateConversation: (id, body) => request(`/api/conversations/${id}`, { method: 'PATCH', body }),
  sendMessage: (id, body) => request(`/api/conversations/${id}/messages`, { method: 'POST', body }),
  markRead: (id) => request(`/api/conversations/${id}/read`, { method: 'POST' }),
  deleteConversation: (id) => request(`/api/conversations/${id}`, { method: 'DELETE' }),

  settings: () => request('/api/settings'),
  saveAi: (body) => request('/api/settings/ai', { method: 'PUT', body }),
  saveAutomation: (body) => request('/api/settings/automation', { method: 'PUT', body }),
  emergencyStop: (active) => request('/api/automation/emergency-stop', { method: 'POST', body: { active } }),
  saveGemini: (body) => request('/api/settings/integrations/gemini', { method: 'PUT', body }),
  saveWhatsApp: (body) => request('/api/settings/integrations/whatsapp', { method: 'PUT', body }),
  testGemini: () => request('/api/integrations/gemini/test', { method: 'POST' }),
  testWhatsApp: () => request('/api/integrations/whatsapp/test', { method: 'POST' }),
  activity: (limit = 60) => request(`/api/activity?limit=${limit}`),
};
