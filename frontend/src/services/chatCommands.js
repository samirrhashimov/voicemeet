// Chat-də niyyət tanıma, hədəf görüşün tapılması və dəyişikliklərin
// çıxarılması. Yazı əməliyyatı yoxdur — nəticə təsdiq kartında göstərilir,
// tətbiq edən tərəf Chat komponentidir.
import {
  formatAzDate,
  isCancelIntent as isCancelWords,
  isConfirmIntent as isConfirmWords,
  parseMeetingRequest,
} from "./meetingParser.js";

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

const MEETING_CUES = ["gorus", "meeting", "tedbir"];

// Qısa fellər söz sərhədi ilə yoxlanılır ("sil" "tehsil"də tutulmasın).
// Giriş artıq normalizə olunmuş sayılır (yalnız a-z).
function hasWord(normalized, word) {
  return new RegExp(`(^|[^a-z])${word}([^a-z]|$)`).test(normalized);
}

function hasAnyWord(normalized, words) {
  return words.some((word) => hasWord(normalized, word));
}

function hasMeetingCue(normalized) {
  if (MEETING_CUES.some((cue) => normalized.includes(cue))) return true;
  // "2-ci", "3 nömrəli", "ikinci" kimi istinadlar da görüşə aiddir.
  return parseOrdinal(normalized) !== null || isLastReference(normalized);
}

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

// Siyahı sözü olsa belə yarat/dəyiş/sil əmri siyahı sayılmır.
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

// Düzəliş istəyi: görüşə istinad + dəyişmə feli ("olsun" daxil).
export function isEditIntent(text) {
  const normalized = normalizeAz(text);

  if (!hasMeetingCue(normalized)) return false;

  return (
    EDIT_CUES.some((cue) => normalized.includes(cue)) ||
    hasWord(normalized, "olsun")
  );
}

// Silmə istəyi: görüşə istinad + silmə feli.
export function isDeleteIntent(text) {
  const normalized = normalizeAz(text);

  if (!hasMeetingCue(normalized)) return false;

  return (
    DELETE_CUES.some((cue) => normalized.includes(cue)) ||
    hasAnyWord(normalized, DELETE_SHORT)
  );
}

// Siyahı istəyi: görüşləri görmək ("sabahkı görüşlərim" daxil).
export function isListIntent(text) {
  const normalized = normalizeAz(text);

  if (LIST_EXCLUDE.some((cue) => normalized.includes(cue))) return false;

  return LIST_CUES.some((cue) => normalized.includes(cue));
}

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

// "2-ci", "2-cü", "3 nömrəli" → sıra nömrəsi (1-dən başlayır).
// Tək rəqəm ("saat 5") istinad sayılmır — şəkilçi və ya "nömrəli" şərtdir.
export function parseOrdinal(text) {
  const normalized = normalizeAz(text);

  const digit = normalized.match(
    /(\d+)\s*(?:-?(?:ci|cu|nji|nci|ncu)|nomreli)/
  );

  if (digit) return Number(digit[1]);

  for (const [word, index] of Object.entries(ORDINAL_WORDS)) {
    if (hasWord(normalized, word)) return index;
  }

  return null;
}

export function isLastReference(text) {
  const normalized = normalizeAz(text);
  return (
    hasWord(normalized, "sonuncu") || normalized.includes("son gorus")
  );
}

const FILTER_MONTHS = {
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

// Siyahı sorğusundakı gün filtri: "sabahkı" → sabahın tarixi, yoxsa null.
export function parseListDateFilter(text, now = new Date()) {
  const normalized = normalizeAz(text);
  const today = bakuToday(now);
  const toIso = (date) => date.toISOString().slice(0, 10);

  if (normalized.includes("birisi gun") || normalized.includes("o biri gun")) {
    const date = new Date(today);
    date.setUTCDate(date.getUTCDate() + 2);
    return toIso(date);
  }

  if (normalized.includes("sabah")) {
    const date = new Date(today);
    date.setUTCDate(date.getUTCDate() + 1);
    return toIso(date);
  }

  if (normalized.includes("bugun") || normalized.includes("bu gun")) {
    return toIso(today);
  }

  const match = normalized.match(
    /(\d{1,2})\s+(yanvar|fevral|mart|aprel|may|iyun|iyul|avqust|sentyabr|oktyabr|noyabr|dekabr)/
  );

  if (match) {
    const day = Number(match[1]);
    const month = FILTER_MONTHS[match[2]];
    const date = new Date(Date.UTC(today.getUTCFullYear(), month, day));

    if (date.getUTCMonth() !== month || date.getUTCDate() !== day) {
      return null;
    }

    if (date < today) date.setUTCFullYear(date.getUTCFullYear() + 1);

    return toIso(date);
  }

  return null;
}

// Lokal (AI-siz) təsnifat — backend-lə eyni qaydalar, cavab forması eyni:
// { intent, dateFilter, targetIndex, targetLast, source }.
export function classifyLocal(text, context = {}, now = new Date()) {
  const normalized = normalizeAz(text);
  const base = { dateFilter: null, targetIndex: null, targetLast: false };

  if (!normalized.trim()) return { intent: "other", ...base, source: "rules" };

  if (context.pendingAction) {
    if (isCancelWords(text)) return { intent: "cancel", ...base, source: "rules" };
    if (isConfirmWords(text)) return { intent: "confirm", ...base, source: "rules" };
  }

  if (isDeleteIntent(text)) {
    return {
      intent: "delete",
      ...base,
      targetIndex: parseOrdinal(text),
      targetLast: isLastReference(text),
      source: "rules",
    };
  }

  if (isEditIntent(text)) {
    return {
      intent: "edit",
      ...base,
      targetIndex: parseOrdinal(text),
      targetLast: isLastReference(text),
      source: "rules",
    };
  }

  if (isListIntent(text)) {
    return {
      intent: "list",
      ...base,
      dateFilter: parseListDateFilter(text, now),
      source: "rules",
    };
  }

  if (SMALLTALK_CUES.some((cue) => normalized.includes(cue))) {
    return { intent: "other", ...base, source: "rules" };
  }

  if (hasWord(normalized, "hi")) return { intent: "other", ...base, source: "rules" };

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
      !CREATE_CUES.some((cue) => normalized.includes(cue)) &&
      normalized.trim().length <= 40
    ) {
      return { intent: context.awaitingTarget, ...base, source: "rules" };
    }
  }

  return { intent: "create", ...base, source: "rules" };
}

// Mətndən hədəf görüşün əlamətləri: sıra, iştirakçı, başlıq, tarix.
export function parseMeetingReference(text) {
  const parsed = parseMeetingRequest(text);

  const quoted = String(text || "").match(/["«»“”]([^"«»“”]+)["«»“”]/);

  return {
    index: parseOrdinal(text),
    last: isLastReference(text),
    participant: parsed.participant,
    title: quoted?.[1]?.trim() || null,
    date: parsed.date,
  };
}

const includesIgnoreCase = (haystack, needle) =>
  String(haystack || "")
    .toLowerCase()
    .includes(String(needle || "").toLowerCase());

// Siyahıda hədəfi tapır. Nəticə: { meeting, candidates } — bir neçə uyğun
// gələndə meeting null, candidates dolu olur (dəqiqləşdirmə üçün).
export function findTargetMeeting(meetings, ref) {
  const list = meetings || [];

  if (list.length === 0) return { meeting: null, candidates: [] };

  if (ref?.index) {
    const meeting = list[ref.index - 1] || null;
    return { meeting, candidates: meeting ? [] : [] };
  }

  if (ref?.last) {
    return { meeting: list[list.length - 1], candidates: [] };
  }

  const scored = [];

  for (const meeting of list) {
    let score = 0;

    if (ref?.participant && meeting.participant) {
      if (includesIgnoreCase(meeting.participant, ref.participant)) score += 3;
      else if (includesIgnoreCase(meeting.title, ref.participant)) score += 2;
    } else if (ref?.participant && meeting.title) {
      if (includesIgnoreCase(meeting.title, ref.participant)) score += 2;
    }

    if (ref?.title && meeting.title) {
      if (includesIgnoreCase(meeting.title, ref.title)) score += 3;
    }

    if (ref?.date && meeting.date === ref.date) score += 1;

    if (score > 0) scored.push({ meeting, score });
  }

  if (scored.length === 0) return { meeting: null, candidates: [] };

  scored.sort((a, b) => b.score - a.score);

  const best = scored[0].score;
  const top = scored.filter((entry) => entry.score === best);

  if (top.length === 1) return { meeting: top[0].meeting, candidates: [] };

  return { meeting: null, candidates: top.map((entry) => entry.meeting) };
}

const EDITABLE = [
  "date",
  "time",
  "duration",
  "participant",
  "email",
  "platform",
  "location",
];

const same = (a, b) => (a ?? null) === (b ?? null);

// Mətndə deyilən yeni dəyərlərdən hədəfdən fərqlənənlər → changes.
export function parseEditChanges(text, target) {
  if (!target) return {};

  const candidate = parseMeetingRequest(text);
  const changes = {};

  for (const field of EDITABLE) {
    if (candidate[field] !== null && !same(candidate[field], target[field])) {
      changes[field] = candidate[field];
    }
  }

  // Başlıq yalnız açıq deyilibsə dəyişir (dırnaq/"mövzu:" ilə).
  const normalized = normalizeAz(text);
  const titleMarked =
    /["«»“”]/.test(String(text || "")) ||
    normalized.includes("movzu") ||
    normalized.includes("basliq");

  if (
    titleMarked &&
    candidate.title &&
    !same(candidate.title, target.title)
  ) {
    changes.title = candidate.title;
  }

  // Onlayn platforma ilə fiziki ünvan bir-birini istisna edir.
  if (changes.platform && !("location" in changes) && target.location) {
    changes.location = null;
  } else if (changes.location && !("platform" in changes) && target.platform) {
    changes.platform = null;
  }

  return changes;
}

export const CHANGE_LABELS = {
  title: "Başlıq",
  date: "Tarix",
  time: "Saat",
  duration: "Müddət",
  participant: "İştirakçı",
  email: "E-poçt",
  platform: "Platforma",
  location: "Məkan",
};

export function formatChangeValue(field, value) {
  if (value === null || value === undefined || value === "") return "—";

  if (field === "date") return formatAzDate(value);
  if (field === "duration") return `${value} dəq`;

  return String(value);
}

// "tarix: 5 dekabr, saat: 17:00" — nəticə mesajı üçün qısa xülasə.
export function describeChanges(changes) {
  return Object.entries(changes || [])
    .filter(([, value]) => value !== null)
    .map(
      ([field, value]) =>
        `${(CHANGE_LABELS[field] || field).toLowerCase()}: ${formatChangeValue(field, value)}`
    )
    .join(", ");
}
