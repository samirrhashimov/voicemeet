const PLATFORMS = ["Google Meet", "Zoom", "Microsoft Teams"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function isRealDate(value) {
  if (!DATE_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}

const textField = (label, max) => (value) => {
  if (value === null || value === "") return { value: null };
  if (typeof value !== "string") return { error: `${label} mətn olmalıdır.` };
  const trimmed = value.trim();
  if (trimmed.length > max) {
    return { error: `${label} ${max} simvoldan uzun ola bilməz.` };
  }
  return { value: trimmed || null };
};

const FIELDS = {
  title: (v) => {
    const r = textField("Başlıq", 120)(v);
    return r.error || r.value ? r : { error: "Başlıq boş ola bilməz." };
  },
  date: (v) =>
    typeof v === "string" && isRealDate(v)
      ? { value: v }
      : { error: "Tarix YYYY-MM-DD formatında və real olmalıdır." },
  time: (v) =>
    typeof v === "string" && TIME_RE.test(v)
      ? { value: v }
      : { error: "Saat HH:MM formatında olmalıdır." },
  duration: (v) => {
    const n = Number(v);
    return Number.isInteger(n) && n >= 5 && n <= 480
      ? { value: n }
      : { error: "Müddət 5 ilə 480 dəqiqə arasında tam ədəd olmalıdır." };
  },
  participant: textField("İştirakçı", 80),
  email: (v) => {
    if (v === null || v === "") return { value: null };
    return typeof v === "string" && EMAIL_RE.test(v.trim())
      ? { value: v.trim() }
      : { error: "E-poçt ünvanı düzgün deyil." };
  },
  platform: (v) => {
    if (v === null || v === "") return { value: null };
    return PLATFORMS.includes(v)
      ? { value: v }
      : { error: `Platforma bunlardan biri olmalıdır: ${PLATFORMS.join(", ")}.` };
  },
  location: textField("Məkan", 200),
};

// Yalnız icazə verilən sahələri götürür və yoxlayır.
// Qaytarır: { value: {...təmiz sahələr}, errors: {sahə: mesaj} }
export function validateMeetingPatch(body) {
  const value = {};
  const errors = {};

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { value, errors: { body: "Sorğunun gövdəsi obyekt olmalıdır." } };
  }

  for (const [field, check] of Object.entries(FIELDS)) {
    if (!(field in body)) continue;
    const result = check(body[field]);
    if (result.error) errors[field] = result.error;
    else value[field] = result.value;
  }

  return { value, errors };
}
