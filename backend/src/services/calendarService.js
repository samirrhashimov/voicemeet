import { getInvalidDetailsError } from "./meetingParser.js";

const TOKENINFO_URL = "https://www.googleapis.com/oauth2/v3/tokeninfo";
const CALENDAR_EVENTS_URL =
  "https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1";
const REQUIRED_SCOPE = "https://www.googleapis.com/auth/calendar.events";

export async function assertCalendarScope(accessToken) {
  const tokenResponse = await fetch(TOKENINFO_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ access_token: accessToken }),
  });

  const tokenInfo = await tokenResponse.json();

  if (!tokenResponse.ok) {
    throw new Error("Google giriş müddəti bitib. Yenidən hesabına qoşul.");
  }

  const grantedScopes = tokenInfo.scope?.split(" ") || [];

  if (!grantedScopes.includes(REQUIRED_SCOPE)) {
    throw new Error(
      "Google Calendar üçün lazımi icazə yoxdur. Hesabdan çıxıb yenidən qoşul."
    );
  }
}

export function buildEventTimeRange(date, time, duration) {
  const invalidError = getInvalidDetailsError({ date, time, duration });

  if (invalidError) {
    throw new Error(invalidError);
  }

  const startDate = new Date(`${date}T${time}:00+04:00`);

  if (Number.isNaN(startDate.getTime()) || startDate <= new Date()) {
    throw new Error("Görüş tarixi və saatı düzgün deyil və ya keçmişdədir.");
  }

  const endDate = new Date(startDate.getTime() + Number(duration) * 60 * 1000);

  return { startDate, endDate };
}

export function buildCalendarEventBody(details) {
  const { startDate, endDate } = buildEventTimeRange(
    details.date,
    details.time,
    details.duration
  );

  const event = {
    summary: details.title || "Görüş",
    description: "VoiceMeet ilə yaradılıb.",
    start: {
      dateTime: startDate.toISOString(),
      timeZone: "Asia/Baku",
    },
    end: {
      dateTime: endDate.toISOString(),
      timeZone: "Asia/Baku",
    },
  };

  if (details.email) {
    event.attendees = [{ email: details.email }];
  }

  if (details.location) {
    event.location = details.location;
  } else if (details.platform === "Google Meet") {
    event.conferenceData = {
      createRequest: {
        requestId: crypto.randomUUID(),
        conferenceSolutionKey: { type: "hangoutsMeet" },
      },
    };
  } else if (details.platform) {
    event.location = details.platform;
    event.description += ` Platforma: ${details.platform}.`;
  }

  return event;
}

export async function createCalendarEvent(accessToken, meetingDetails) {
  const invalidError = getInvalidDetailsError(meetingDetails);

  if (invalidError) {
    throw new Error(invalidError);
  }

  await assertCalendarScope(accessToken);

  const event = buildCalendarEventBody(meetingDetails);

  const response = await fetch(CALENDAR_EVENTS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(event),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data.error?.message || "Google Calendar-da görüş yaratmaq mümkün olmadı."
    );
  }

  return data;
}

// Aydın etiketlənmiş demo simulyasiya: heç bir real sorğu getmir.
export function buildDemoEvent(details) {
  const { startDate, endDate } = buildEventTimeRange(
    details.date,
    details.time,
    details.duration
  );

  const code = Math.random().toString(36).slice(2, 6);
  const stamp = Date.now().toString(36);

  const event = {
    id: `demo-${stamp}-${code}`,
    summary: details.title || "Görüş",
    description: "VoiceMeet DEMO simulyasiyası.",
    start: {
      dateTime: startDate.toISOString(),
      timeZone: "Asia/Baku",
    },
    end: {
      dateTime: endDate.toISOString(),
      timeZone: "Asia/Baku",
    },
    attendees: details.email ? [{ email: details.email }] : [],
    demo: true,
  };

  if (details.location) {
    event.location = details.location;
  } else if (details.platform === "Google Meet") {
    event.hangoutLink = `https://meet.google.com/demo-${code}`;
  } else if (details.platform) {
    event.location = details.platform;
  }

  return event;
}
