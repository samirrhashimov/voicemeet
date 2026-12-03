import { parseMeetingRequest, updateMeetingDetails } from "./meetingParser.js";

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_MODEL = "openrouter/free";
const TIMEOUT_MS = 20000;

export function isAiEnabled() {
  return Boolean(process.env.OPENROUTER_API_KEY);
}

function bakuNow(now = new Date()) {
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Baku",
  }).format(now);
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Baku",
    weekday: "long",
  }).format(now);

  return { date, weekday };
}

function buildPrompt(now) {
  const { date, weekday } = bakuNow(now);

  return `You extract meeting details from a spoken request, usually in Azerbaijani.
Today is ${weekday}, ${date} (timezone Asia/Baku).
Reply with ONLY one JSON object, no markdown, with exactly these keys:
{"title": string|null, "date": "YYYY-MM-DD"|null, "time": "HH:mm" (24h)|null,
 "duration": minutes as integer|null, "participant": string|null,
 "email": string|null, "platform": "Google Meet"|"Zoom"|"Microsoft Teams"|null,
 "location": string|null}
Rules: use null for anything not stated, never invent values. Resolve relative
dates (sabah, birisi gün, gələn həftə...) from today. "location" is only for a
physical address; if the meeting is online set "platform" and "location" null.`;
}

function extractJson(content) {
  const match = String(content || "").match(/\{[\s\S]*\}/);
  return match ? JSON.parse(match[0]) : null;
}

const str = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);

// Modelin cavabını yoxlayıb təmiz formata salır; yararsızdırsa null.
export function normalizeAiDetails(raw) {
  if (!raw || typeof raw !== "object") return null;

  const date = str(raw.date);
  const time = str(raw.time);
  const duration = Number(raw.duration);
  const email = str(raw.email);

  return {
    title: str(raw.title),
    date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
    time: time && /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : null,
    duration: Number.isFinite(duration) && duration > 0 ? Math.round(duration) : null,
    participant: str(raw.participant),
    email: email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null,
    platform: ["Google Meet", "Zoom", "Microsoft Teams"].includes(raw.platform)
      ? raw.platform
      : null,
    location: str(raw.location),
  };
}

function buildUpdatePrompt(now, details) {
  return `${buildPrompt(now)}

The user is answering follow-up questions about a meeting that is already
partly known. Known details so far: ${JSON.stringify(details)}.
The user's message is a short answer. Extract ONLY what the message states;
use null for every key it does not mention. Do not repeat known details.
A bare name is the participant; a street/office description is the location.`;
}

// Ümumi JSON rejimli çağırış: sistem təlimatı + istifadəçi mətni,
// cavabın içindən ilk JSON obyekti çıxarılır (tapılmasa null).
export async function chatJson(systemPrompt, userText) {
  const response = await fetch(OPENROUTER_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.OPENROUTER_MODEL || DEFAULT_MODEL,
      temperature: 0,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: String(userText) },
      ],
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`OpenRouter ${response.status}`);
  }

  const data = await response.json();
  return extractJson(data.choices?.[0]?.message?.content);
}

async function callOpenRouter(text, now, systemPrompt = buildPrompt(now)) {
  return normalizeAiDetails(await chatJson(systemPrompt, text));
}

// AI ilə təhlil edir; AI söndürülübsə və ya xəta olarsa regex parserə qayıdır.
// AI-nin tapmadığı sahələr regex nəticəsi ilə doldurulur.
export async function parseMeetingSmart(text, now = new Date()) {
  const fallback = parseMeetingRequest(text, now);

  if (!isAiEnabled()) return { details: fallback, source: "rules" };

  try {
    const ai = await callOpenRouter(text, now);

    if (!ai) return { details: fallback, source: "rules" };

    const details = { ...fallback };
    for (const [key, value] of Object.entries(ai)) {
      if (value !== null) details[key] = value;
    }

    // Onlayn platforma varsa fiziki ünvan qalmasın.
    if (details.platform) details.location = null;

    // AI ad tapıb başlıq verməyibsə, başlıq regex-in (səhv ola bilən) adından yox, AI-nin adından qurulsun.
    if (ai.participant && !ai.title) details.title = `${ai.participant} ilə görüş`;

    return { details, source: "ai" };
  } catch (err) {
    console.warn(`AI parse failed, using rules: ${err.message}`);
    return { details: fallback, source: "rules" };
  }
}

// Əskik məlumata verilən cavabı AI ilə təhlil edir. Yalnız boş sahələr
// doldurulur; AI söndürülübsə və ya xəta olarsa regex qaydalarına qayıdır.
export async function updateMeetingSmart(details, answer, now = new Date()) {
  const fallback = () => ({
    details: updateMeetingDetails(details, answer, now),
    source: "rules",
  });

  if (!isAiEnabled()) return fallback();

  try {
    const ai = await callOpenRouter(answer, now, buildUpdatePrompt(now, details));

    if (!ai) return fallback();

    const updated = { ...details };
    for (const [key, value] of Object.entries(ai)) {
      const empty = updated[key] === null || updated[key] === undefined || updated[key] === "";
      if (empty && value !== null) updated[key] = value;
    }

    if (updated.platform) updated.location = null;

    return { details: updated, source: "ai" };
  } catch (err) {
    console.warn(`AI update failed, using rules: ${err.message}`);
    return fallback();
  }
}
