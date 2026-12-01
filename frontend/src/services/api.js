// Backend API klienti. Backend əlçatmazdırsa fetch TypeError atır və
// çağıran tərəf lokal (birbaşa Firebase/Calendar) rejimə keçə bilər.

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:3001";

async function request(
  path,
  { method = "GET", body, idToken, extraHeaders = {} } = {}
) {
  const headers = { "Content-Type": "application/json", ...extraHeaders };

  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(data.error || "Backend sorğusu uğursuz oldu.");
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

export function isBackendUnreachable(error) {
  return error instanceof TypeError;
}

export const parseMeetingRemote = (text) =>
  request("/api/meetings/parse", { method: "POST", body: { text } });

export const updateMeetingRemote = (details, answer) =>
  request("/api/meetings/parse/update", {
    method: "POST",
    body: { details, answer },
  });

export const createMeetingRemote = (
  details,
  calendarAccessToken,
  idToken,
  { demo = false } = {}
) =>
  request("/api/meetings", {
    method: "POST",
    body: { details, calendarAccessToken, demo },
    idToken,
  });

export const getMeetingsRemote = (idToken) =>
  request("/api/meetings", { idToken });

// Backend: PUT yalnız göndərilən sahələri dəyişir, DELETE 204 qaytarır.
export const updateMeetingById = (id, fields, idToken) =>
  request(`/api/meetings/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: fields,
    idToken,
  });

export const deleteMeetingById = (id, idToken) =>
  request(`/api/meetings/${encodeURIComponent(id)}`, {
    method: "DELETE",
    idToken,
  });
