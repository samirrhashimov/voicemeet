// Google Calendar tokeni səhifə yenilənəndə itməsin deyə saxlanılır.
// Tokenin öz ömrü ~1 saatdır; vaxtı keçmişdirsə atılır və ayarlardan
// yenidən qoşulmaq lazım gəlir.

export const CALENDAR_TOKEN_KEY = "voicemeet-calendar-token";

// 1 saatlıq ömür üçün ehtiyatlı hədd.
const MAX_AGE_MS = 55 * 60 * 1000;

export function loadCalendarToken() {
  try {
    const raw = localStorage.getItem(CALENDAR_TOKEN_KEY);

    if (!raw) return null;

    const { token, obtainedAt } = JSON.parse(raw);

    if (!token || !obtainedAt) return null;

    if (Date.now() - obtainedAt > MAX_AGE_MS) {
      localStorage.removeItem(CALENDAR_TOKEN_KEY);
      return null;
    }

    return token;
  } catch {
    return null;
  }
}

export function saveCalendarToken(token) {
  try {
    if (!token) {
      localStorage.removeItem(CALENDAR_TOKEN_KEY);
    } else {
      localStorage.setItem(
        CALENDAR_TOKEN_KEY,
        JSON.stringify({ token, obtainedAt: Date.now() })
      );
    }
    return true;
  } catch {
    // Gizli rejim və s. — yaddaş əlçatan olmaya bilər.
    return false;
  }
}

export function clearCalendarToken() {
  try {
    localStorage.removeItem(CALENDAR_TOKEN_KEY);
  } catch {
    // Yaddaş əlçatan olmaya bilər.
  }
}
