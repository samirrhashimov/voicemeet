// İstifadəçi mesajının niyyətini təyin edir: list/create/edit/delete/
// confirm/cancel/other. AI (OpenRouter) aktivdirsə kontekstlə birlikdə o
// qərar verir, yoxdursa və ya xəta olarsa qayda əsaslı təsnifat işləyir.
import { chatJson, isAiEnabled } from "./aiParser.js";

// Azərbaycan hərflərini ASCII-yə endirir ("sabahkı görüşlərim" ilə
// "sabahki goruslerim" eyni tutulur).
export function normalizeAz(text) {
  return String(text || "")
    .replace(/İ/g, "i")
    .toLowerCase()
    .replace(/ə/g, "e")
    .replace(/ğ/g, "g")
    .replace(/ı/g, "i")
    .replace(/ö/g, "o")
    .replace(/ü/g, "u")
    .replace(/ç/g, "c")
    .replace(/ş/g, "s");
}

function hasWord(normalized, word) {
  return new RegExp(`(^|[^a-z])${word}([^a-z]|$)`).test(normalized);
}

function hasAnyWord(normalized, words) {
  return words.some((word) => hasWord(normalized, word));
}

const MEETING_CUES = ["gorus", "meeting", "tedbir"];

const LIST_CUES = [
  "goruslerim",
  "gorusleri",
  "gorusler",
  "gorusum",
  "siyahi",
  "yaxinlasan",
  "teqvim",
  "calendar",
  "upcoming",
  "novbeti",
];

const LIST_EXCLUDE = [
  "yarat",
  "teyin",
  "elave",
  "planla",
  "kecir",
  "deyis",
  "duzelt",
  "duzelis",
  "yenile",
  "sil",
];

const CREATE_CUES = ["yarat", "teyin", "elave et", "planla"];

const EDIT_CUES = [
  "deyis",
  "duzelis",
  "duzelt",
  "kecir",
  "kocur",
  "ertele",
  "texire",
  "yenile",
  "redakte",
];

const DELETE_CUES = ["legv", "iptal"];
const DELETE_SHORT = ["sil", "poz"];

const CONFIRM_WORDS = [
  "beli",
  "he",
  "heh",
  "ok",
  "okay",
  "okey",
  "tesdiq",
  "tesdiqle",
  "raziyam",
  "duzdur",
  "yaxsidir",
  "eledir",
  "yarat",
  "getsin",
  "olsun",
];

const CANCEL_WORDS = [
  "legv",
  "legv et",
  "imtina",
  "dayan",
  "dayandir",
  "vaz kec",
  "cancel",
];

const SMALLTALK_CUES = [
  "salam",
  "sagol",
  "tesekkur",
  "hello",
  "hey",
  "necesen",
  "ne bacarir",
  "ne bacarirsan",
  "komek",
  "help",
  "kimsen",
];

const ORDINAL_WORDS = {
  birinci: 1,
  ikinci: 2,
  ucuncu: 3,
  dorduncu: 4,
  besinci: 5,
  altinci: 6,
  yeddinci: 7,
  sekkizinci: 8,
  doqquzuncu: 9,
  onuncu: 10,
};

// "2-ci", "3 nömrəli" → sıra (1-dən). Tək rəqəm istinad sayılmır.
export function parseOrdinal(text) {
  const norm = normalizeAz(text);
  let index = 0;
  while (index < norm.length) {
    const code = norm.charCodeAt(index);
    if (code < 48 || code > 57) {
      index++;
      continue;
    }

    const start = index;
    while (index < norm.length) {
      const digit = norm.charCodeAt(index);
      if (digit < 48 || digit > 57) break;
      index++;
    }

    const digitEnd = index;
    while (/\s/.test(norm[index] || "")) index++;
    const suffixStart = norm[index] === "-" ? index + 1 : index;
    if (
      ["ci", "cu", "nji", "nci", "ncu"].some((suffix) =>
        norm.startsWith(suffix, suffixStart)
      )
    ) {
      return Number(norm.slice(start, digitEnd));
    }
    if (suffixStart === index && norm.startsWith("nomreli", index)) {
      return Number(norm.slice(start, digitEnd));
    }
  }

  for (const [word, index] of Object.entries(ORDINAL_WORDS)) {
    if (hasWord(norm, word)) return index;
  }

  return null;
}

export function isLastReference(text) {
  const norm = normalizeAz(text);
  return hasWord(norm, "sonuncu") || norm.includes("son gorus");
}

function hasMeetingCue(norm) {
  if (MEETING_CUES.some((cue) => norm.includes(cue))) return true;
  return parseOrdinal(norm) !== null || isLastReference(norm);
}

export function isEditRules(text) {
  const norm = normalizeAz(text);
  if (!hasMeetingCue(norm)) return false;
  return EDIT_CUES.some((cue) => norm.includes(cue)) || hasWord(norm, "olsun");
}

export function isDeleteRules(text) {
  const norm = normalizeAz(text);
  if (!hasMeetingCue(norm)) return false;
  return (
    DELETE_CUES.some((cue) => norm.includes(cue)) || hasAnyWord(norm, DELETE_SHORT)
  );
}

function stripTrailingPunctuation(text) {
  let end = text.length;
  while (end > 0 && ".?!…".includes(text[end - 1])) end--;
  return text.slice(0, end);
}

export function isConfirmRules(text) {
  const norm = stripTrailingPunctuation(normalizeAz(text).trim());
  if (CONFIRM_WORDS.includes(norm)) return true;
  return norm.includes("tesdiq et");
}

export function isCancelRules(text) {
  const norm = stripTrailingPunctuation(normalizeAz(text).trim());
  if (CANCEL_WORDS.includes(norm)) return true;
  return norm.includes("legv et") || norm.includes("vaz kec");
}

function isListRules(text) {
  const norm = normalizeAz(text);
  if (LIST_EXCLUDE.some((cue) => norm.includes(cue))) return false;
  return LIST_CUES.some((cue) => norm.includes(cue));
}

const MONTHS = {
  yanvar: 0,
  fevral: 1,
  mart: 2,
  aprel: 3,
  may: 4,
  iyun: 5,
  iyul: 6,
  avqust: 7,
  sentyabr: 8,
  oktyabr: 9,
  noyabr: 10,
  dekabr: 11,
};

function bakuToday(now = new Date()) {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Baku",
  })
    .format(now)
    .split("-")
    .map(Number);

  return new Date(Date.UTC(y, m - 1, d));
}

const toIso = (date) => date.toISOString().slice(0, 10);

// Siyahı sorğusundakı gün filtri: "sabahkı" → sabahın tarixi, yoxsa null.
export function parseDateFilter(text, now = new Date()) {
  const norm = normalizeAz(text);
  const today = bakuToday(now);

  if (norm.includes("birisi gun") || norm.includes("o biri gun")) {
    const date = new Date(today);
    date.setUTCDate(date.getUTCDate() + 2);
    return toIso(date);
  }

  if (norm.includes("sabah")) {
    const date = new Date(today);
    date.setUTCDate(date.getUTCDate() + 1);
    return toIso(date);
  }

  if (norm.includes("bugun") || norm.includes("bu gun")) {
    return toIso(today);
  }

  const match = norm.match(
    /(\d{1,2})\s+(yanvar|fevral|mart|aprel|may|iyun|iyul|avqust|sentyabr|oktyabr|noyabr|dekabr)/
  );

  if (match) {
    const day = Number(match[1]);
    const month = MONTHS[match[2]];
    const date = new Date(Date.UTC(today.getUTCFullYear(), month, day));

    if (date.getUTCMonth() !== month || date.getUTCDate() !== day) {
      return null;
    }

    if (date < today) date.setUTCFullYear(date.getUTCFullYear() + 1);

    return toIso(date);
  }

  return null;
}

const INTENTS = ["list", "create", "edit", "delete", "confirm", "cancel", "other"];

// Qayda əsaslı təsnifat (AI-nin fallback-u).
// context: { awaitingTarget?: "edit"|"delete"|null, pendingAction?: bool }
export function classifyIntentRules(text, context = {}, now = new Date()) {
  const norm = normalizeAz(text);
  const base = { dateFilter: null, targetIndex: null, targetLast: false };

  if (!norm.trim()) return { intent: "other", ...base, source: "rules" };

  // Təsdiq gözləyən kart varsa "bəli"/"ləğv et" birbaşa yönlənir.
  if (context.pendingAction) {
    if (isCancelRules(text)) return { intent: "cancel", ...base, source: "rules" };
    if (isConfirmRules(text)) return { intent: "confirm", ...base, source: "rules" };
  }

  if (isDeleteRules(text)) {
    return {
      intent: "delete",
      ...base,
      targetIndex: parseOrdinal(text),
      targetLast: isLastReference(text),
      source: "rules",
    };
  }

  if (isEditRules(text)) {
    return {
      intent: "edit",
      ...base,
      targetIndex: parseOrdinal(text),
      targetLast: isLastReference(text),
      source: "rules",
    };
  }

  if (isListRules(text)) {
    return {
      intent: "list",
      ...base,
      dateFilter: parseDateFilter(text, now),
      source: "rules",
    };
  }

  if (SMALLTALK_CUES.some((cue) => norm.includes(cue))) {
    return { intent: "other", ...base, source: "rules" };
  }

  if (hasWord(norm, "hi")) return { intent: "other", ...base, source: "rules" };

  // "Hansı görüşü silim?" sualına qısa cavab ("2-ci", ad, tarix).
  if (context.awaitingTarget === "edit" || context.awaitingTarget === "delete") {
    const ordinal = parseOrdinal(text);
    const last = isLastReference(text);

    if (ordinal !== null || last) {
      return {
        intent: context.awaitingTarget,
        ...base,
        targetIndex: ordinal,
        targetLast: last,
        source: "rules",
      };
    }

    // Açıq yeni əmr deyilsə qısa mətn hədəf istinadı sayılır.
    if (
      !CREATE_CUES.some((cue) => norm.includes(cue)) &&
      norm.trim().length <= 40
    ) {
      return { intent: context.awaitingTarget, ...base, source: "rules" };
    }
  }

  return { intent: "create", ...base, source: "rules" };
}

function bakuStamp(now = new Date()) {
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Baku",
  }).format(now);
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Baku",
    weekday: "long",
  }).format(now);

  return `${weekday}, ${date}`;
}

function buildIntentPrompt(now, context) {
  const lastAssistant = String(context?.lastAssistant || "").slice(0, 400);

  return `You classify a user message in a voice-driven meeting assistant (usually Azerbaijani, sometimes ASCII without special letters).
Today is ${bakuStamp(now)} (timezone Asia/Baku).
Conversation context: the assistant's last message was: ${JSON.stringify(lastAssistant || "(none)")}.
Awaiting-target state: ${JSON.stringify(context?.awaitingTarget || null)} ("edit"/"delete" means the assistant asked WHICH meeting to change and waits for an answer like "2-ci" or a name).

Reply with ONLY one JSON object, no markdown:
{"intent": "list"|"create"|"edit"|"delete"|"confirm"|"cancel"|"other", "dateFilter": "YYYY-MM-DD"|null, "targetIndex": integer 1-based|null, "targetLast": boolean}

Rules:
- "list": user wants to SEE meetings ("görüşlərim", "sabahkı görüşlərim", "təqvim", "növbəti görüşüm"). If a day is mentioned (sabah, bugün, 5 dekabr...), resolve dateFilter from today, else null.
- "create": user wants to MAKE a new meeting (date/time/participant details, "yarat", "təyin et", "planla").
- "edit": user wants to CHANGE an existing meeting ("dəyiş", "keçir", "olsun" with a meeting reference).
- "delete": user wants to REMOVE a meeting ("sil", "poz", "ləğv et" with a meeting reference).
- "confirm"/"cancel": only when the assistant is waiting for confirmation ("bəli", "ləğv et").
- If awaiting-target is set and the message answers it (number, name, date), return that intent with targetIndex/targetLast.
- "other": greetings, thanks, help, or anything unrelated to meetings.`;
}

// AI ilə təsnifat; AI söndürülübsə və ya xəta olarsa qaydalara qayıdır.
export async function classifyIntentSmart(text, context = {}, now = new Date()) {
  if (!isAiEnabled()) return classifyIntentRules(text, context, now);

  try {
    const raw = await chatJson(buildIntentPrompt(now, context), `User message: ${String(text)}`);

    const intent = INTENTS.includes(raw?.intent) ? raw.intent : null;

    if (!intent) return classifyIntentRules(text, context, now);

    const dateFilter =
      typeof raw.dateFilter === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.dateFilter)
        ? raw.dateFilter
        : null;
    const targetIndex =
      Number.isInteger(raw.targetIndex) && raw.targetIndex > 0 ? raw.targetIndex : null;

    return {
      intent,
      dateFilter,
      targetIndex,
      targetLast: raw.targetLast === true,
      source: "ai",
    };
  } catch (err) {
    console.warn(`AI intent failed, using rules: ${err.message}`);
    return classifyIntentRules(text, context, now);
  }
}
