// Klient validasiyaları — mesajlar backend-lə eyni dildədir.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidEmail(value) {
  return EMAIL_RE.test(String(value || "").trim());
}

function isRealDate(value) {
  if (!DATE_RE.test(value)) return false;

  const parsed = new Date(`${value}T00:00:00Z`);

  return (
    !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
  );
}

// Düzəliş formasının yoxlanması: ilk xətanın mətni, yoxsa null.
export function validateMeetingForm(details) {
  const data = details || {};

  if (!data.date) return "Tarix tələb olunur.";
  if (!isRealDate(data.date)) {
    return "Tarix YYYY-MM-DD formatında və real olmalıdır.";
  }
  if (!data.time) return "Saat tələb olunur.";
  if (!TIME_RE.test(data.time)) return "Saat HH:mm formatında olmalıdır.";

  if (
    data.duration === null ||
    data.duration === undefined ||
    data.duration === ""
  ) {
    return "Müddət tələb olunur.";
  }

  const duration = Number(data.duration);

  if (!Number.isInteger(duration) || duration < 1 || duration > 1440) {
    return "Müddət 1 ilə 1440 dəqiqə arasında tam ədəd olmalıdır.";
  }

  if (data.email && !isValidEmail(data.email)) {
    return "E-poçt ünvanı yanlışdır.";
  }
  if (data.title && data.title.length > 120) {
    return "Başlıq ən çox 120 simvol ola bilər.";
  }
  if (data.participant && data.participant.length > 100) {
    return "İştirakçı ən çox 100 simvol ola bilər.";
  }
  if (data.location && data.location.length > 200) {
    return "Ünvan ən çox 200 simvol ola bilər.";
  }

  return null;
}
