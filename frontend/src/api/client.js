/**
 * API client for HeatWatch Ahmedabad.
 * Strictly implements endpoints matching backend/app/schemas.py.
 * Keeps JWT in module-level memory only (never localStorage).
 */

let authToken = null;

export function setAuthToken(token) {
  authToken = token || null;
}

export function getAuthToken() {
  return authToken;
}

async function request(path, options = {}) {
  const headers = {
    Accept: 'application/json',
    ...options.headers,
  };

  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  if (options.body && typeof options.body === 'object' && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(options.body);
  }

  let response;
  try {
    response = await fetch(path, { ...options, headers });
  } catch {
    throw new Error('Could not reach the server. Check that the backend is running on port 8000.');
  }

  if (!response.ok) {
    let errorDetail = '';
    try {
      const data = await response.json();
      if (typeof data.detail === 'string') {
        errorDetail = data.detail;
      } else if (Array.isArray(data.detail)) {
        errorDetail = data.detail.map((d) => d.msg || `${d.loc?.join('.')}: ${d.msg}`).join(', ');
      } else if (data.message) {
        errorDetail = data.message;
      }
    } catch {
      // response body was not JSON
    }

    if (response.status === 401) {
      throw new Error(errorDetail || 'Invalid credentials or session expired. Please sign in again.');
    }
    if (response.status === 403) {
      throw new Error(errorDetail || 'Permission denied. Approver role is required to perform this action.');
    }
    if (response.status === 404) {
      throw new Error(errorDetail || 'The requested resource was not found. Verify the ward ID or parameters.');
    }
    if (response.status === 422) {
      throw new Error(`Invalid request parameters: ${errorDetail || 'check required fields'}. Correct the input and submit again.`);
    }
    if (response.status >= 500) {
      throw new Error(`Server encountered an error (${response.status}): ${errorDetail || 'internal failure'}. Check backend logs.`);
    }

    throw new Error(errorDetail || `Request failed with status ${response.status}. Check your request and try again.`);
  }

  if (response.status === 204) {
    return null;
  }
  return response.json();
}

export async function getHealth() {
  return request('/health');
}

export async function login(username, password) {
  const data = await request('/api/v1/auth/login', {
    method: 'POST',
    body: { username, password },
  });
  if (data?.access_token) {
    setAuthToken(data.access_token);
  }
  return data;
}

export function logout() {
  setAuthToken(null);
}

export async function getRiskMap(day = 0) {
  return request(`/api/v1/risk/map?day=${encodeURIComponent(day)}`);
}

export async function getSummary() {
  return request('/api/v1/summary');
}

export async function getWard(id) {
  return request(`/api/v1/wards/${encodeURIComponent(id)}`);
}

export async function lookupWard(lat, lon) {
  return request(`/api/v1/wards/lookup?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`);
}

export async function whatIf(body) {
  return request('/api/v1/whatif', {
    method: 'POST',
    body,
  });
}

export async function getAlerts() {
  return request('/api/v1/alerts');
}

export async function draftAlert(body) {
  return request('/api/v1/alerts/draft', {
    method: 'POST',
    body,
  });
}

export async function approveAlert(id) {
  return request(`/api/v1/alerts/${encodeURIComponent(id)}/approve`, {
    method: 'POST',
  });
}

export async function sendAlert(id, body = {}) {
  return request(`/api/v1/alerts/${encodeURIComponent(id)}/send`, {
    method: 'POST',
    body,
  });
}

export async function sendChatMessage(body) {
  return request('/api/chatbot/chat', {
    method: 'POST',
    body,
  });
}

export async function getChatbotHealth() {
  return request('/api/chatbot/health');
}

export async function clearChatSession(sessionId) {
  return request(`/api/chatbot/session/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  });
}

