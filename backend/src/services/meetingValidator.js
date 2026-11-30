export const PLATFORMS = ["Google Meet", "Zoom", "Microsoft Teams"];

const MAX_DURATION = 24 * 60;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function isRealDate(value) {
  if (!DATE_RE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

// Görüş Asia/Baku (UTC+4) vaxtı ilə verilir.
function isInPast(date, time, now) {
  return new Date(`${date}T${time}:00+04:00`).getTime() < now.getTime();
}

function checkText(errors, field, value, max) {
  if (value === null || value === undefined) return;
  if (typeof value !== "string") {
    errors.push(`${field} mətn olmalıdır.`);
  } else if (value.length > max) {
    errors.push(`${field} ən çox ${max} simvol ola bilər.`);
  }
}

// Görüş məlumatlarını yoxlayır və xəta mətnlərinin siyahısını qaytarır.
// requireAll: tarix, saat və müddət mütləq olmalıdır.
// rejectPast: keçmiş tarix/saat qəbul edilmir.
export function validateMeetingDetails(
  details,
  { requireAll = false, rejectPast = false, now = new Date() } = {}
) {
  const errors = [];

  if (!details || typeof details !== "object" || Array.isArray(details)) {
    return ["Görüş məlumatları obyekt olmalıdır."];
  }

  const { title, date, time, duration, participant, email, platform, location } =
    details;

  checkText(errors, "Başlıq", title, 120);
  checkText(errors, "İştirakçı", participant, 100);
  checkText(errors, "Ünvan", location, 200);

  if (date !== null && date !== undefined) {
    if (typeof date !== "string" || !isRealDate(date)) {
      errors.push("Tarix YYYY-MM-DD formatında və real olmalıdır.");
    }
  } else if (requireAll) {
    errors.push("Tarix tələb olunur.");
  }

  if (time !== null && time !== undefined) {
    if (typeof time !== "string" || !TIME_RE.test(time)) {
      errors.push("Saat HH:mm formatında olmalıdır.");
    }
  } else if (requireAll) {
    errors.push("Saat tələb olunur.");
  }

  if (duration !== null && duration !== undefined) {
    const value = Number(duration);
    if (!Number.isInteger(value) || value < 1 || value > MAX_DURATION) {
      errors.push(`Müddət 1 ilə ${MAX_DURATION} dəqiqə arasında tam ədəd olmalıdır.`);
    }
  } else if (requireAll) {
    errors.push("Müddət tələb olunur.");
  }

  if (email !== null && email !== undefined) {
    if (typeof email !== "string" || !EMAIL_RE.test(email)) {
      errors.push("E-poçt ünvanı yanlışdır.");
    }
  }

  if (platform !== null && platform !== undefined && !PLATFORMS.includes(platform)) {
    errors.push(`Platforma bunlardan biri olmalıdır: ${PLATFORMS.join(", ")}.`);
  }

  if (
    rejectPast &&
    errors.length === 0 &&
    typeof date === "string" &&
    typeof time === "string" &&
    isInPast(date, time, now)
  ) {
    errors.push("Görüş vaxtı keçmişdə ola bilməz.");
  }

  return errors;
}

// PUT üçün icazə verilən sahələri ayırır (digərləri nəzərə alınmır).
export const EDITABLE_FIELDS = [
  "title",
  "date",
  "time",
  "duration",
  "participant",
  "email",
  "platform",
  "location",
];

export function pickEditable(body) {
  const picked = {};
  for (const key of EDITABLE_FIELDS) {
    if (body && Object.prototype.hasOwnProperty.call(body, key)) {
      picked[key] = body[key];
    }
  }
  return picked;
}
