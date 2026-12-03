
const months = {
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

const numberWords = {
  sifir: 0,
  sıfır: 0,
  bir: 1,
  iki: 2,
  uc: 3,
  üç: 3,
  dord: 4,
  dörd: 4,
  bes: 5,
  beş: 5,
  alti: 6,
  altı: 6,
  yeddi: 7,
  sekkiz: 8,
  doqquz: 9,
  on: 10,
  iyirmi: 20,
  otuz: 30,
  qirx: 40,
  qırx: 40,
  əlli: 50,
  elli: 50,
};

const LOCATION_CUES = [
  "ofis",
  "ünvan",
  "unvan",
  "küçə",
  "kuce",
  "prospekt",
  "bina",
  "mərtəbə",
  "mertebe",
  "otaq",
  "mərkəz",
  "merkez",
  "restoran",
  "kafe",
];

function capitalize(text) {
  const value = String(text || "").trim();

  if (!value) return value;

  return value.charAt(0).toUpperCase() + value.slice(1);
}

function parseSpokenTime(text) {
  // 10:30 və ya 10.30
  let match = text.match(/(?:saat\s*)?(\d{1,2})[:.](\d{2})/);

  if (match) {
    const hour = Number(match[1]);
    const minute = Number(match[2]);

    if (hour <= 23 && minute <= 59) {
      return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    }
  }

  // "saat 10-da", "saat 3-də", "saat 10" (dəqiqəsiz) və ya cavab kimi yalnız "10 da".
  // 1-7 arası saatlar iş günü fərziyyəsi ilə günortadan sonra sayılır (3 → 15:00);
  // nəticə təsdiq kartında göstərilir və istifadəçi düzəldə bilər.
  match =
    text.match(
      /saat\s*(\d{1,2})(?:\s*-\s*|\s+)?(?:da|də|ta|tə|a|ə)?(?![\p{L}\d:.])/u
    ) || text.match(/^\s*(\d{1,2})\s*-?\s*(?:da|də|ta|tə)\s*$/u);

  if (match) {
    let hour = Number(match[1]);

    if (hour >= 1 && hour <= 7) hour += 12;

    if (hour <= 23) {
      return `${String(hour).padStart(2, "0")}:00`;
    }
  }

  // Saat on otuzda
  match = text.match(
    /(?:saat\s+)?(on|iyirmi|otuz|qirx|qırx|bir|iki|uc|üç|dord|dörd|bes|beş)\s+(otuz|on|iyirmi|qirx|qırx|əlli|elli|bir|iki|uc|üç|dord|dörd|bes|beş)(?:da|də|ta|tə)?/
  );

  if (match) {
    const hour = numberWords[match[1]];
    const minute = numberWords[match[2]];

    if (hour <= 23 && minute <= 59) {
      return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    }
  }

  return null;
}

// Asia/Baku-nun bugünkü tarixini UTC gecəyarısı kimi qaytarır.
// Server hansı saat qurşağında olursa olsun nəticə eyni qalır.
function bakuToday(now = new Date()) {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Baku",
  })
    .format(now)
    .split("-")
    .map(Number);

  return new Date(Date.UTC(y, m - 1, d));
}

function toIsoDate(date) {
  return date.toISOString().slice(0, 10);
}

function parseDate(text, now = new Date()) {
  const today = bakuToday(now);

  if (text.includes("sabah")) {
    const tomorrow = new Date(today);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);

    return toIsoDate(tomorrow);
  }

  const dateMatch = text.match(
    /(\d{1,2})\s+(yanvar|fevral|mart|aprel|may|iyun|iyul|avqust|sentyabr|oktyabr|noyabr|dekabr)/
  );

  if (!dateMatch) return null;

  const day = Number(dateMatch[1]);
  const month = months[dateMatch[2]];

  const date = new Date(Date.UTC(today.getUTCFullYear(), month, day));

  if (date.getUTCMonth() !== month || date.getUTCDate() !== day) {
    return null;
  }

  if (date < today) {
    date.setUTCFullYear(date.getUTCFullYear() + 1);
  }

  return toIsoDate(date);
}

function parseDuration(text) {
  if (/yarım\s*saat/.test(text)) {
    return 30;
  }

  const hourMatch = text.match(/(\d+)\s*saatlıq/);

  if (hourMatch) {
    return Number(hourMatch[1]) * 60;
  }

  const durationMatch = text.match(
    /(\d+)\s*(?:dəqiqə|deqiqe|minut)(?:lik)?/
  );

  if (durationMatch) {
    return Number(durationMatch[1]);
  }

  return null;
}

function parseParticipant(rawText) {
  // Platform adları ("google" -> "goog"+"le") ad kimi tutulmasın.
  const text = rawText
    .replace(/\S+@\S+/g, " ") // e-poçt ünvanı ad sayılmasın ("leyla@example.com" → "Ley")
    .replace(/google\s*meet/g, " ")
    .replace(/google/g, " ")
    .replace(/microsoft teams/g, " ")
    .replace(/\b(zoom|teams|meet)\b/g, " ");

  // Müraciət: "Qafar bəylə", "Aysel xanım ilə" → ad müraciətlə birlikdə.
  const honorific = text.match(
    /(?:^|\s)([a-zəğıöüşç]{2,})\s+(bəy|bey|xanım|xanim)(?:\s*(?:lə|la|le|ilə|ile))?(?![a-zəğıöüşç])/
  );

  if (honorific) {
    const title = honorific[2][0] === "x" ? "xanım" : "bəy";
    return `${capitalize(honorific[1])} ${title}`;
  }

  const explicit =
    text.match(/(?:^|\s)([a-zəğıöüşç]+?)\s+(?:ilə|ile)\s+(?:görüş|gorus)/) ||
    text.match(/(?:^|\s)([a-zəğıöüşç]+?)(?:lə|la|le)\s+(?:görüş|gorus)/);

  if (explicit) return capitalize(explicit[1]);

  // "Leyla ilə ... görüş": ad ilə arasında başqa söz olanda da şəkilçi kəsilməsin
  // (yoxsa aşağıdakı -la/-lə qaydası "Leyla"nı "Ley" edir).
  const withIle = text.match(/(?:^|\s)([a-zəğıöüşç]{2,})\s+(?:ilə|ile)(?![a-zəğıöüşç])/);

  if (withIle && !["saat", "gün", "gun"].includes(withIle[1])) {
    return capitalize(withIle[1]);
  }

  const withoutPlatforms = text;

  // -lə/-la şəkilçili isim cümlənin istənilən yerində ola bilər
  // (məs: "Aysellə 45 dəqiqəlik ... görüş").
  // Qeyd: \b Azərbaycan hərflərini tanımır, ona görə lookahead işlədilir.
  const suffixed = withoutPlatforms.match(
    /(?:^|\s)([a-zəğıöüşç]{2,}?)(?:lə|la|le)(?![a-zəğıöüşç])/
  );

  if (suffixed) return capitalize(suffixed[1]);

  return null;
}

function parseEmail(text) {
  const match = text.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i);

  return match ? match[0] : null;
}

function parsePlatform(text) {
  if (text.includes("google meet")) {
    return "Google Meet";
  }

  if (text.includes("zoom")) {
    return "Zoom";
  }

  if (text.includes("teams")) {
    return "Microsoft Teams";
  }

  return null;
}

function parseLocation(text) {
  if (text.includes("ofis")) {
    return "Ofis";
  }

  const match = text.match(/(?:ünvan|unvan|yer|məkan|mekan)\s*:?\s*([^,.;!?]+)/);

  if (match && match[1].trim()) {
    return capitalize(match[1]);
  }

  return null;
}

function parseTitle(text, participant) {
  const quoted = text.match(/["«»“”]([^"«»“”]+)["«»“”]/);

  if (quoted && quoted[1].trim()) {
    return quoted[1].trim();
  }

  const topic = text.match(/(?:mövzu|movzu|başlıq|basliq)\s*:?\s*([^,.;!?]+)/);

  if (topic && topic[1].trim()) {
    return capitalize(topic[1]);
  }

  if (participant) {
    return `${participant} ilə görüş`;
  }

  return "Görüş";
}

// Qısa cavab (məs: "Aysel") iştirakçı adı kimi qəbul edilir.
function guessName(normalized) {
  if (/[@\d]/.test(normalized)) return null;

  if (LOCATION_CUES.some((cue) => normalized.includes(cue))) return null;

  const words = normalized.split(/\s+/).filter(Boolean);

  if (words.length < 1 || words.length > 2 || normalized.length > 30) {
    return null;
  }

  return words.map(capitalize).join(" ");
}

export function parseMeetingRequest(text, now = new Date()) {
  const normalized = String(text || "").toLowerCase();

  const participant = parseParticipant(normalized);
  const platform = parsePlatform(normalized);

  // Onlayn platforma deyilibsə o üstündür, yoxsa fiziki ünvan axtarılır.
  const location = platform ? null : parseLocation(normalized);

  return {
    title: parseTitle(normalized, participant),
    date: parseDate(normalized, now),
    time: parseSpokenTime(normalized),
    duration: parseDuration(normalized),
    participant,
    email: parseEmail(normalized),
    platform,
    location,
  };
}

export function getMissingDetails(details) {
  const questions = [];

  if (!details.date) {
    questions.push("Görüş hansı tarixdə olacaq?");
  }

  if (!details.time) {
    questions.push("Görüş saat neçədə olacaq?");
  }

  if (!details.duration) {
    questions.push("Görüş neçə dəqiqə davam edəcək?");
  }

  if (!details.participant) {
    questions.push("Görüşdə kim iştirak edəcək?");
  }

  if (!details.platform && !details.location) {
    questions.push(
      "Görüş onlayn olacaq, yoxsa fiziki ünvanı yazın? (məs: Google Meet, Zoom və ya ofis ünvanı)"
    );
  }

  // E-poçt yalnız onlayn görüşdə soruşulur — fiziki ünvanda dəvət göndərilmir.
  if (!details.email && !details.location) {
    questions.push("İştirakçının e-poçt ünvanı nədir? (dəvət üçün)");
  }

  return questions;
}

// Cavabdan bütün əskik sahələri doldurmağa çalışır.
export function updateMeetingDetails(details, answer, now = new Date()) {
  const raw = String(answer || "").trim();
  const normalized = raw.toLowerCase();

  const updatedDetails = { ...details };

  const foundDate = parseDate(normalized, now);
  const foundTime = parseSpokenTime(normalized);
  const foundDuration = parseDuration(normalized);
  const foundEmail = parseEmail(normalized);
  const foundPlatform = parsePlatform(normalized);

  // Cavab başqa sahə üçün idisə (məs: "sabah"), ad/ünvan təxmin edilmir.
  const recognizedAsOther =
    foundDate || foundTime || foundDuration || foundEmail || foundPlatform;

  if (!updatedDetails.date && foundDate) {
    updatedDetails.date = foundDate;
  }

  if (!updatedDetails.time && foundTime) {
    updatedDetails.time = foundTime;
  }

  if (!updatedDetails.duration && foundDuration) {
    updatedDetails.duration = foundDuration;
  }

  if (!updatedDetails.email && foundEmail) {
    updatedDetails.email = foundEmail;
  }

  if (!updatedDetails.participant) {
    updatedDetails.participant =
      parseParticipant(normalized) ||
      (!recognizedAsOther ? guessName(normalized) : null);
  }

  if (!updatedDetails.platform && foundPlatform) {
    updatedDetails.platform = foundPlatform;
  }

  if (!updatedDetails.platform && !updatedDetails.location) {
    updatedDetails.location =
      parseLocation(normalized) ||
      (!recognizedAsOther
        ? guessLocation(raw, normalized, updatedDetails)
        : null);
  }

  return updatedDetails;
}

// Tanınmayan uzun cavab: iştirakçı artıq məlumdursa, ünvan sayılır.
function guessLocation(raw, normalized, details) {
  const trimmed = String(raw || "").trim();

  if (trimmed.length < 3 || trimmed.length > 120) return null;
  if (parseEmail(normalized)) return null;
  if (parsePlatform(normalized)) return null;
  if (parseDate(normalized) || parseSpokenTime(normalized)) return null;
  if (parseDuration(normalized)) return null;

  const hasCue = LOCATION_CUES.some((cue) => normalized.includes(cue));

  if (!details.participant && !hasCue) return null;

  return capitalize(trimmed);
}

// Tarix/saat/müddət cəhətdən yararsızdırsa xəta mətni, yoxsa null.
export function getInvalidDetailsError(details) {
  const { date, time, duration } = details || {};

  if (
    !date ||
    !time ||
    !Number.isFinite(Number(duration)) ||
    Number(duration) <= 0
  ) {
    return "Tarix, saat və müddət məlumatlarını yoxla.";
  }

  return null;
}

export function isPhysicalMeeting(details) {
  return Boolean(details?.location);
}
