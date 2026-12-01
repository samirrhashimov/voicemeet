import { getInvalidDetailsError } from "./meetingParser";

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

// Google Calendar API üçün event gövdəsi.
export function buildCalendarEventBody(details, { demo = false } = {}) {
  const { startDate, endDate } = buildEventTimeRange(
    details.date,
    details.time,
    details.duration
  );

  const event = {
    summary: details.title || "Görüş",
    description: demo
      ? "VoiceMeet DEMO simulyasiyası."
      : "VoiceMeet ilə yaradılıb.",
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
