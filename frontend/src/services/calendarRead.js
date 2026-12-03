// Google Calendar-dan yaxınlaşan tədbirləri oxuyub chat-də göstərilən
// görüş formatına çevirir. Heç bir yazı əməliyyatı yoxdur.
import { formatAzDate, formatTimeRange } from "./meetingParser.js";

const EVENTS_URL =
  "https://www.googleapis.com/calendar/v3/calendars/primary/events";

// ISO tarix-saatdan Asia/Baku üzrə { date, time } çıxarır.
export function splitBakuDateTime(iso) {
  const date = new Date(iso);

  if (Number.isNaN(date.getTime())) return { date: null, time: null };

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Baku",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const get = (type) => parts.find((part) => part.type === type)?.value;

  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${get("hour")}:${get("minute")}`,
  };
}

// Təqvimdən yaxınlaşan tədbirlər (ən tez başlayandan sıralı).
export async function fetchCalendarEvents(
  token,
  { maxResults = 20, fetchImpl = fetch } = {}
) {
  if (!token) {
    throw new Error("Google Calendar qoşulmayıb.");
  }

  const params = new URLSearchParams({
    timeMin: new Date().toISOString(),
    maxResults: String(maxResults),
    singleEvents: "true",
    orderBy: "startTime",
  });

  let response;

  try {
    response = await fetchImpl(`${EVENTS_URL}?${params}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new Error("Google Calendar-a qoşulmaq mümkün olmadı.");
  }

  if (response.status === 401 || response.status === 403) {
    throw new Error(
      "Google girişinin müddəti bitib. Tənzimləmələrdən Calendar-ı yenidən qoşun."
    );
  }

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(
      data.error?.message || "Təqvimdən görüşləri oxumaq mümkün olmadı."
    );
  }

  const data = await response.json().catch(() => ({}));

  return Array.isArray(data.items) ? data.items : [];
}

// Calendar tədbiri → chat-in görüş formatı. Günlük (all-day) tədbirlər
// görüş sayılmır və siyahıya düşmür.
export function normalizeCalendarEvents(items) {
  const out = [];

  for (const item of items || []) {
    if (!item || item.status === "cancelled") continue;
    if (!item.start?.dateTime || !item.end?.dateTime) continue;

    const { date, time } = splitBakuDateTime(item.start.dateTime);
    if (!date || !time) continue;

    const start = new Date(item.start.dateTime).getTime();
    const end = new Date(item.end.dateTime).getTime();
    const duration =
      Number.isFinite(start) && Number.isFinite(end) && end > start
        ? Math.round((end - start) / 60000)
        : null;

    const attendees = Array.isArray(item.attendees) ? item.attendees : [];
    const named = attendees.find(
      (entry) => entry.displayName && !entry.self
    );

    out.push({
      id: `cal-${item.id}`,
      calendarEventId: item.id,
      title: item.summary || "Görüş",
      date,
      time,
      duration,
      participant: named?.displayName || null,
      email: attendees.find((entry) => entry.email && !entry.self)?.email || null,
      platform: null,
      location: item.location || null,
      status: "created",
      meetLink: item.hangoutLink || null,
      calendarLink: item.htmlLink || null,
      source: "calendar",
    });
  }

  return out;
}

const meetingStart = (meeting) =>
  new Date(`${meeting.date}T${meeting.time || "00:00"}:00+04:00`);

// Firestore + Təqvim siyahısını birləşdirir: eyni Calendar tədbiri iki
// yerdə varsa yaddaşdakı (daha zəngin) versiya saxlanılır.
export function mergeMeetings(dbMeetings, calendarMeetings) {
  const byEventId = new Map();

  for (const meeting of dbMeetings || []) {
    if (meeting?.calendarEventId) {
      byEventId.set(meeting.calendarEventId, true);
    }
  }

  const merged = (dbMeetings || []).map((meeting) => ({
    ...meeting,
    source: meeting.source || "db",
  }));

  for (const meeting of calendarMeetings || []) {
    if (meeting?.calendarEventId && byEventId.has(meeting.calendarEventId)) {
      continue;
    }
    merged.push(meeting);
  }

  return merged;
}

// Yalnız yaxınlaşanlar: tarixi keçmişlər düşür, sıralama vaxta görə.
export function getUpcoming(meetings, now = new Date(), limit = 10) {
  const upcoming = (meetings || []).filter((meeting) => {
    if (!meeting?.date) return false;
    const at = meetingStart(meeting);
    return Number.isNaN(at.getTime()) || at >= now;
  });

  upcoming.sort((a, b) =>
    `${a.date}T${a.time || ""}`.localeCompare(`${b.date}T${b.time || ""}`)
  );

  return upcoming.slice(0, limit);
}

function placeOf(meeting) {
  return meeting.location || meeting.platform || "";
}

// Bakı vaxtı ilə bugünkü tarix (YYYY-MM-DD).
export function bakuTodayIso(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baku" }).format(now);
}

// Chat-ə yazılan nömrəli siyahı — nömrələr düzəliş/silmə istəyində işlənir.
export function formatMeetingsText(
  meetings,
  { calendarConnected = true, title = null, emptyText = null } = {}
) {
  if (!meetings || meetings.length === 0) {
    return (
      emptyText ||
      "Yaxınlaşan görüşün yoxdur."
    );
  }

  const lines = [
    `${title || `Yaxınlaşan görüşlərin (${meetings.length})`}:`,
    ...meetings.map((meeting, index) => {
      const when = meeting.time
        ? `${formatAzDate(meeting.date)}, ${formatTimeRange(meeting.time, meeting.duration)}`
        : formatAzDate(meeting.date);
      const place = placeOf(meeting);
      return `${index + 1}. ${meeting.title || "Görüş"} — ${when}${place ? ` • ${place}` : ""}`;
    }),
  ];

  if (!calendarConnected) {
    lines.push("", "Qeyd: Google Təqvim qoşulmayıb — yalnız yadda saxlanılanlar göstərilir.");
  }

  return lines.join("\n");
}
