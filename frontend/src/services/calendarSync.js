// Görüş Görüşlərim səhifəsində dəyişdiriləndə və ya silinəndə Google
// Calendar tədbirini də yeniləyir. Bu funksiyalar heç vaxt xəta atmır:
// nəticə obyekti qaytarır, çağıran tərəf istifadəçiyə mesaj göstərir.
import { loadCalendarToken } from "./calendarToken.js";

const EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";

const CALENDAR_FIELDS = ["title", "date", "time", "duration", "email", "platform", "location"];

// Demo və ya Calendar tədbiri olmayan görüşlər üçün sinxronizasiya lazım deyil.
export function hasRealCalendarEvent(meeting) {
  const id = meeting?.calendarEventId;
  if (!id) return false;
  if (meeting.status === "demo" || String(id).startsWith("demo-")) return false;
  return true;
}

// Dəyişən sahələrdən Google Calendar "patch" gövdəsi qurur.
export function buildCalendarPatch(meeting, changes) {
  const merged = { ...meeting, ...changes };
  const patch = {};

  if ("title" in changes) patch.summary = merged.title || "Görüş";

  if ("date" in changes || "time" in changes || "duration" in changes) {
    const start = new Date(`${merged.date}T${merged.time}:00+04:00`);
    const end = new Date(start.getTime() + Number(merged.duration) * 60 * 1000);

    if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
      patch.start = { dateTime: start.toISOString(), timeZone: "Asia/Baku" };
      patch.end = { dateTime: end.toISOString(), timeZone: "Asia/Baku" };
    }
  }

  if ("email" in changes) {
    patch.attendees = merged.email ? [{ email: merged.email }] : [];
  }

  if ("location" in changes || "platform" in changes) {
    if (merged.location) {
      patch.location = merged.location;
    } else if (merged.platform && merged.platform !== "Google Meet") {
      patch.location = merged.platform;
    } else {
      patch.location = "";
    }

    // Meet linki yoxdursa və platforma Google Meet seçilibsə, yeni link yarat.
    if (merged.platform === "Google Meet" && !merged.meetLink) {
      patch.conferenceData = {
        createRequest: {
          requestId: crypto.randomUUID(),
          conferenceSolutionKey: { type: "hangoutsMeet" },
        },
      };
    }
  }

  return patch;
}

function tokenProblem(status) {
  return status === 401 || status === 403
    ? "Google girişinin müddəti bitib. Tənzimləmələrdən Calendar-ı yenidən qoşun."
    : null;
}

async function errorMessage(response) {
  const known = tokenProblem(response.status);
  if (known) return known;
  const data = await response.json().catch(() => ({}));
  return data.error?.message || "Google Calendar sorğusu uğursuz oldu.";
}

// Nəticə: { status: "ok" | "skipped" | "no-token" | "error", message? }
export async function syncCalendarUpdate(
  meeting,
  changes,
  { token = loadCalendarToken(), fetchImpl = fetch } = {}
) {
  if (!hasRealCalendarEvent(meeting)) return { status: "skipped" };

  const touchesCalendar = Object.keys(changes || {}).some((key) =>
    CALENDAR_FIELDS.includes(key)
  );
  if (!touchesCalendar) return { status: "skipped" };

  if (!token) {
    return {
      status: "no-token",
      message: "Google Calendar qoşulu deyil, təqvimdəki tədbir dəyişmədi.",
    };
  }

  const patch = buildCalendarPatch(meeting, changes);
  if (Object.keys(patch).length === 0) return { status: "skipped" };

  try {
    const url = `${EVENTS_URL}/${encodeURIComponent(meeting.calendarEventId)}?conferenceDataVersion=1&sendUpdates=none`;
    const response = await fetchImpl(url, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(patch),
    });

    if (!response.ok) {
      return { status: "error", message: await errorMessage(response) };
    }

    return { status: "ok" };
  } catch {
    return { status: "error", message: "Google Calendar-a qoşulmaq mümkün olmadı." };
  }
}

export async function syncCalendarDelete(
  meeting,
  { token = loadCalendarToken(), fetchImpl = fetch } = {}
) {
  if (!hasRealCalendarEvent(meeting)) return { status: "skipped" };

  if (!token) {
    return {
      status: "no-token",
      message: "Google Calendar qoşulu deyil, tədbiri təqvimdən əl ilə silin.",
    };
  }

  try {
    const url = `${EVENTS_URL}/${encodeURIComponent(meeting.calendarEventId)}?sendUpdates=none`;
    const response = await fetchImpl(url, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });

    // 404/410: tədbir artıq təqvimdə yoxdur, bu da uğurdur.
    if (response.ok || response.status === 404 || response.status === 410) {
      return { status: "ok" };
    }

    return { status: "error", message: await errorMessage(response) };
  } catch {
    return { status: "error", message: "Google Calendar-a qoşulmaq mümkün olmadı." };
  }
}
