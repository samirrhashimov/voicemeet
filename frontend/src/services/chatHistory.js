// Söhbət tarixçəsi (localStorage): hər söhbət mesajları və axın vəziyyəti
// ilə saxlanılır, qaldığı yerdən davam edir.

const KEY = "voicemeet-chats-v1";
const MAX_CHATS = 50;

export function createChat() {
  return {
    id: `chat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    updatedAt: Date.now(),
    messages: [],
    meetingDetails: null,
    pendingField: null,
    skipped: [],
    activeId: null,
    pendingAction: null,
    pendingTargetFor: null,
  };
}

function sanitizeValue(value) {
  if (value === null || value === undefined) return value;

  // Firestore Timestamp → millis (JSON-ə düşmür).
  if (typeof value?.toMillis === "function") return value.toMillis();

  if (Array.isArray(value)) return value.map(sanitizeValue);

  if (typeof value === "object") {
    const out = {};

    for (const [key, entry] of Object.entries(value)) {
      out[key] = sanitizeValue(entry);
    }

    return out;
  }

  return value;
}

function normalizeChat(chat) {
  return {
    id: chat.id,
    updatedAt: chat.updatedAt || 0,
    messages: Array.isArray(chat.messages) ? chat.messages : [],
    meetingDetails: chat.meetingDetails ?? null,
    pendingField: chat.pendingField ?? null,
    skipped: Array.isArray(chat.skipped) ? chat.skipped : [],
    activeId: chat.activeId ?? null,
    pendingAction: chat.pendingAction ?? null,
    pendingTargetFor: chat.pendingTargetFor ?? null,
  };
}

function isValidChat(chat) {
  return (
    chat && typeof chat.id === "string" && Array.isArray(chat.messages)
  );
}

export function loadChatStore() {
  try {
    const raw = localStorage.getItem(KEY);

    if (!raw) return null;

    const data = JSON.parse(raw);

    if (!data || !Array.isArray(data.chats)) return null;

    const chats = data.chats.filter(isValidChat).map(normalizeChat);
    let activeChatId = null;

    if (chats.some((chat) => chat.id === data.activeChatId)) {
      activeChatId = data.activeChatId;
    } else if (chats.length > 0) {
      activeChatId = [...chats].sort((a, b) => b.updatedAt - a.updatedAt)[0].id;
    }

    return { activeChatId, chats };
  } catch {
    return null;
  }
}

export function saveChatStore(store) {
  try {
    const chats = [...(store?.chats || [])]
      .filter(isValidChat)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, MAX_CHATS)
      .map((chat) => sanitizeValue(normalizeChat(chat)));

    localStorage.setItem(
      KEY,
      JSON.stringify({ activeChatId: store?.activeChatId ?? null, chats })
    );
    return true;
  } catch {
    return false;
  }
}

// Sessiya keşləri: marşrut dəyişəndə (unmount) itməsin.
let memoryStore = null;

export function getMemoryStore() {
  return memoryStore;
}

export function setMemoryStore(store) {
  memoryStore = store;
}

const HISTORY_KEY = "voicemeet-history";

export function loadHistoryEnabled() {
  try {
    return localStorage.getItem(HISTORY_KEY) !== "off";
  } catch {
    return true;
  }
}

export function saveHistoryEnabled(on) {
  try {
    localStorage.setItem(HISTORY_KEY, on ? "on" : "off");
    return true;
  } catch {
    return false;
  }
}

// Başlıq: ilk istifadəçi mesajı (yoxdursa "Yeni söhbət").
export function deriveTitle(messages) {
  const first = (messages || []).find(
    (message) => message.role === "user" && message.text
  );
  const text = String(first?.text || "")
    .replace(/\s+/g, " ")
    .trim();

  if (!text) return "Yeni söhbət";

  return text.length > 36 ? `${text.slice(0, 36)}…` : text;
}
