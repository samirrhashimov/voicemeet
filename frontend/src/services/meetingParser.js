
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

// "Görüş neçə dəqiqə davam edəcək?" sualına qısa cavab: "45", "1 saat",
// "45 dəq". Yalnız bu sual verilərkən çağırılır (adi mətndə "10" kimi rəqəm
// saat və ya tarix ola bilər). 5-480 dəqiqə arası qəbul edilir.
export function parseDurationAnswer(answer) {
  const text = String(answer || "")
    .toLowerCase()
    .trim()
    .replace(/[.!?…]+$/g, "")
    .replace(/,/g, ".");

  const inRange = (minutes) =>
    Number.isFinite(minutes) && minutes >= 5 && minutes <= 480
      ? Math.round(minutes)
      : null;

  const bare = text.match(/^(\d{1,3})$/);
  if (bare) return inRange(Number(bare[1]));

  const minutes = text.match(/^(\d{1,3})\s*(?:dəqiqə|deqiqe|dəq|deq|dq|minut|min)$/);
  if (minutes) return inRange(Number(minutes[1]));

  const hours = text.match(/^(\d{1,2}(?:\.\d)?)\s*(?:saat|saatlıq)$/);
  if (hours) return inRange(Number(hours[1]) * 60);

  if (/^(?:bir|1)\s*saat(?:lıq)?$/.test(text)) return 60;
  if (/^(?:yarım\s*saat|yarim\s*saat)$/.test(text)) return 30;

  return null;
}

function parseParticipant(rawText) {
  // E-poçt ünvanı ad sayılmasın: "leyla@example.com" → "Ley" olmasın.
  const text = rawText.replace(/\S+@\S+/g, " ");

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

  const withoutPlatforms = text
    .replace(/google meet/g, " ")
    .replace(/microsoft teams/g, " ")
    .replace(/\b(zoom|teams|meet)\b/g, " ");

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

// Çatışmayan sahələr sual sırası ilə. E-poçt yalnız onlayn görüşdə
// soruşulur — fiziki ünvanda dəvət göndərilmir.
const MISSING_RULES = [
  {
    field: "date",
    question: "Görüş hansı tarixdə olacaq?",
    missing: (d) => !d.date,
  },
  {
    field: "time",
    question: "Görüş saat neçədə olacaq?",
    missing: (d) => !d.time,
  },
  {
    field: "duration",
    question: "Görüş neçə dəqiqə davam edəcək?",
    missing: (d) => !d.duration,
  },
  {
    field: "participant",
    question: "Görüşdə kim iştirak edəcək?",
    missing: (d) => !d.participant,
  },
  {
    field: "place",
    question:
      "Görüş onlayn olacaq, yoxsa fiziki ünvanı yazın? (məs: Google Meet, Zoom və ya ofis ünvanı)",
    missing: (d) => !d.platform && !d.location,
  },
  {
    field: "email",
    question: "İştirakçının e-poçt ünvanı nədir? (dəvət üçün)",
    missing: (d) => !d.email && !d.location,
  },
];

// Yaratmaq üçün mütləq olanlar — bunları keçmək olmur.
export const REQUIRED_FIELDS = ["date", "time", "duration"];

export function getMissingList(details, skipped = []) {
  const skip = new Set(skipped || []);
  const data = details || {};

  return MISSING_RULES.filter(
    (rule) => !skip.has(rule.field) && rule.missing(data)
  );
}

export function getMissingDetails(details, skipped = []) {
  return getMissingList(details, skipped).map((item) => item.question);
}

function normWords(text) {
  return ` ${String(text || "")
    .toLowerCase()
    .replace(/saatlıq/g, " ")
    .replace(/[.,!?;:…]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()} `;
}

const SKIP_WORDS = [
  "yox",
  "yoxdur",
  "yoxdu",
  "xeyr",
  "lazım deyil",
  "lazim deyil",
  "gərək deyil",
  "gerek deyil",
  "gərək yoxdur",
  "gerek yoxdur",
  "vacib deyil",
  "önəmli deyil",
  "onemli deyil",
  "fərqi yoxdur",
  "ferqi yoxdur",
  "fərq etməz",
  "ferq etmez",
  "keç",
  "kec",
  "skip",
  "bilmirəm",
  "bilmirem",
];

const FIELD_CUES = [
  {
    field: "email",
    cues: ["e-poçt", "epoçt", "e-poct", "epoct", "e-mail", "email", "mail", "poçt", "poct"],
  },
  {
    field: "participant",
    cues: ["iştirakçı", "istirakci", "adam", "participant"],
  },
  { field: "date", cues: ["tarix", "date", "gün", "gun"] },
  { field: "time", cues: ["saat", "vaxt", "time"] },
  { field: "duration", cues: ["müddət", "muddet", "dəqiqə", "deqiqe", "duration"] },
  {
    field: "place",
    cues: [
      "platforma",
      "zoom",
      "meet",
      "teams",
      "ünvan",
      "unvan",
      "ofis",
      "yer",
      "məkan",
      "mekan",
      "location",
    ],
  },
];

function hasSkipWord(phrase) {
  return SKIP_WORDS.some((word) => phrase.includes(` ${word} `));
}

// Təkcə keçmək sözlərindən ibarət cavab ("yox", "keç").
export function isBareSkip(text) {
  const cleaned = String(text || "")
    .toLowerCase()
    .trim()
    .replace(/[.?!…\s]+$/g, "");

  return SKIP_WORDS.includes(cleaned);
}

// "email yoxdur" kimi açıq sahə göstərilən keçmələr.
export function detectExplicitSkips(text) {
  const phrase = normWords(text);

  if (!hasSkipWord(phrase)) return [];

  return FIELD_CUES.filter(({ cues }) =>
    cues.some((cue) => phrase.includes(cue))
  ).map(({ field }) => field);
}

// Keçmək istəyi hansı sahəyə aiddir: açıq deyilibsə o, yoxsa hazırkı sual.
export function detectSkippedField(text, pendingField) {
  const explicit = detectExplicitSkips(text);

  if (explicit.length > 0) return explicit[0];
  if (hasSkipWord(normWords(text))) return pendingField || null;

  return null;
}

const CANCEL_WORDS = [
  "ləğv",
  "legv",
  "ləğv et",
  "legv et",
  "imtina",
  "dayan",
  "dayandır",
  "dayandir",
  "vaz keç",
  "vaz kec",
  "cancel",
];

export function isCancelIntent(text) {
  const cleaned = String(text || "")
    .toLowerCase()
    .trim()
    .replace(/[.?!…\s]+$/g, "");

  if (CANCEL_WORDS.includes(cleaned)) return true;

  return (
    cleaned.includes("ləğv et") ||
    cleaned.includes("legv et") ||
    cleaned.includes("vaz keç") ||
    cleaned.includes("vaz kec")
  );
}

const CONFIRM_WORDS = [
  "bəli",
  "beli",
  "hə",
  "he",
  "həh",
  "ok",
  "okay",
  "okey",
  "təsdiq",
  "tesdiq",
  "təsdiqlə",
  "tesdiqle",
  "razıyam",
  "raziyam",
  "düzdür",
  "duzdur",
  "yaxşıdır",
  "yaxsidir",
  "elədir",
  "eledir",
  "yarad",
  "yarat",
  "getsin",
  "olsun",
];

export function isConfirmIntent(text) {
  const cleaned = String(text || "")
    .toLowerCase()
    .trim()
    .replace(/[.?!…\s]+$/g, "");

  if (CONFIRM_WORDS.includes(cleaned)) return true;

  return cleaned.includes("təsdiq et") || cleaned.includes("tesdiq et");
}

// Cavabda açıq deyilən DOLU sahələr (düzəliş üçün təmizlənir).
export function detectCorrections(text, details) {
  if (!text || !details) return [];

  const normalized = String(text).toLowerCase();
  const out = [];

  if (details.date && parseDate(normalized)) out.push("date");
  if (details.time && parseSpokenTime(normalized)) out.push("time");
  if (details.duration && parseDuration(normalized)) out.push("duration");
  if (details.email && parseEmail(normalized)) out.push("email");
  if (details.platform && parsePlatform(normalized)) out.push("platform");
  if (details.location && parseLocation(normalized)) out.push("location");

  if (details.participant) {
    const explicit = parseParticipant(normalized);
    const guessed = !explicit && guessName(normalized);
    const marked =
      normalized.includes("olsun") ||
      FIELD_CUES.find((entry) => entry.field === "participant").cues.some(
        (cue) => normalized.includes(cue)
      );

    if (explicit || (guessed && marked)) out.push("participant");
  }

  return out;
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

const AZ_MONTHS = [
  "yanvar",
  "fevral",
  "mart",
  "aprel",
  "may",
  "iyun",
  "iyul",
  "avqust",
  "sentyabr",
  "oktyabr",
  "noyabr",
  "dekabr",
];

const AZ_WEEKDAYS = [
  "bazar",
  "bazar ertəsi",
  "çərşənbə axşamı",
  "çərşənbə",
  "cümə axşamı",
  "cümə",
  "şənbə",
];

// "2026-12-03" → "3 dekabr, cümə axşamı". Yararsızdırsa olduğu kimi qaytarır.
export function formatAzDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));

  if (!match) return iso;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) return iso;

  const date = new Date(year, month - 1, day);

  if (date.getMonth() !== month - 1 || date.getDate() !== day) return iso;

  return `${day} ${AZ_MONTHS[month - 1]}, ${AZ_WEEKDAYS[date.getDay()]}`;
}

// "10:30" + 45 → "10:30 - 11:15". Yararsızdırsa saat olduğu kimi qaytarır.
export function formatTimeRange(time, duration) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(time || ""));
  const minutes = Number(duration);

  if (!match || !Number.isFinite(minutes)) return time;

  const end = Number(match[1]) * 60 + Number(match[2]) + minutes;
  const pad = (value) => String(value).padStart(2, "0");

  return `${time} - ${pad(Math.floor(end / 60) % 24)}:${pad(end % 60)}`;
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
