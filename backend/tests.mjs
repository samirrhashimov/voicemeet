import { createApp } from "./src/app.js";
import { parseMeetingSmart } from "./src/services/aiParser.js";
import {
  classifyIntentRules,
  classifyIntentSmart,
  normalizeAz,
  parseDateFilter,
} from "./src/services/intentClassifier.js";
import { validateMeetingDetails } from "./src/services/meetingValidator.js";
import {
  buildCalendarEventBody,
  buildDemoEvent,
} from "./src/services/calendarService.js";
import {
  getInvalidDetailsError,
  getMissingDetails,
  parseMeetingRequest as parseMeetingRequestAt,
  updateMeetingDetails as updateMeetingDetailsAt,
} from "./src/services/meetingParser.js";

// Sabit vaxt: Bakıda 29.11.2026 00:30 (UTC-də hələ 28.11). Testlər serverin
// saat qurşağından və real tarixdən asılı deyil.
const NOW = new Date("2026-11-28T20:30:00Z");
const parseMeetingRequest = (text) => parseMeetingRequestAt(text, NOW);
const updateMeetingDetails = (details, answer) =>
  updateMeetingDetailsAt(details, answer, NOW);

let failures = 0;
function check(name, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) {
    console.log(`OK   ${name}`);
  } else {
    failures++;
    console.log(`FAIL ${name}\n  actual:   ${a}\n  expected: ${e}`);
  }
}

createApp();
console.log("OK   app wiring");

// 1. Taskdakı ssenari: "3 dekabr saat 10:30-da Aysellə 45 dəqiqəlik Google Meet görüşü yarat"
const d1 = parseMeetingRequest(
  "3 dekabr saat 10:30-da Aysellə 45 dəqiqəlik Google Meet görüşü yarat"
);
check("scenario.title", d1.title, "Aysel ilə görüş");
check("scenario.time", d1.time, "10:30");
check("scenario.duration", d1.duration, 45);
check("scenario.participant", d1.participant, "Aysel");
check("scenario.platform", d1.platform, "Google Meet");
check("scenario.date", d1.date, "2026-12-03");
check("scenario.email", d1.email, null);
check("scenario.missing", getMissingDetails(d1), [
  "İştirakçının e-poçt ünvanı nədir? (dəvət üçün)",
]);

// 2. E-poçt əmrdə varsa soruşulmamalıdır
const d2 = parseMeetingRequest(
  "sabah saat 14:00-da Aysellə 30 dəqiqəlik zoom görüşü yarat, e-poçt aysel@example.com"
);
check("email.from-command", d2.email, "aysel@example.com");
check("email.platform", d2.platform, "Zoom");

// 2b. Asia/Baku: UTC ilə Bakı arasında gün fərqi olanda "sabah" Bakıya görə hesablanır
check(
  "baku.sabah-after-midnight",
  parseMeetingRequestAt("sabah saat 10:00-da Aysellə görüş", new Date("2026-11-28T20:30:00Z")).date,
  "2026-11-30"
);
check(
  "baku.sabah-daytime",
  parseMeetingRequestAt("sabah saat 10:00-da Aysellə görüş", new Date("2026-11-28T10:00:00Z")).date,
  "2026-11-29"
);
check(
  "baku.year-rollover",
  parseMeetingRequestAt("3 yanvar saat 10:00-da Aysellə görüş", new Date("2026-12-31T21:30:00Z")).date,
  "2027-01-03"
);

// 2c. Dəqiqəsiz saat yazılışları
for (const [text, expected] of [
  ["sabah saat 10-da Aysellə 45 dəqiqəlik Google Meet görüşü yarat", "10:00"],
  ["saat 12-də", "12:00"],
  ["saat 3-də", "15:00"],
  ["saat 10 da", "10:00"],
  ["saat 10:30-da", "10:30"],
  ["saat 14-də", "14:00"],
]) {
  check(`time.${text.slice(0, 28)}`, parseMeetingRequest(text).time, expected);
}
check("time.answer-only", updateMeetingDetails({ time: null }, "10 da").time, "10:00");
check("time.no-false-positive", parseMeetingRequest("45 dəqiqəlik görüş").time, null);

// 3. Dəqiqləşdirmə cavabları bütün sahələri doldurmalıdır
let d3 = parseMeetingRequest("görüş yarat");
check("empty.missing-count", getMissingDetails(d3).length, 6);
d3 = updateMeetingDetails(d3, "sabah");
check("update.date", d3.date, "2026-11-30");
d3 = updateMeetingDetails(d3, "saat 10:30-da");
check("update.time", d3.time, "10:30");
d3 = updateMeetingDetails(d3, "Aysel");
check("update.participant", d3.participant, "Aysel");
d3 = updateMeetingDetails(d3, "aysel@example.com");
check("update.email", d3.email, "aysel@example.com");
d3 = updateMeetingDetails(d3, "45 dəqiqə");
check("update.duration", d3.duration, 45);
d3 = updateMeetingDetails(d3, "google meet");
check("update.platform", d3.platform, "Google Meet");
check("update.missing-now", getMissingDetails(d3), []);

// 4. Fiziki ünvan
const d4 = parseMeetingRequest("sabah saat 12-də ofisdə Tural ilə görüş");
check("location.ofis", d4.location, "Ofis");
check("location.platform-null", d4.platform, null);

// 4b. "Google" sözü iştirakçı kimi tanınmamalıdır
const d4b = parseMeetingRequest(
  "sabah saat 10:30-da 30 dəqiqəlik google meet görüş yarat"
);
check("no-participant.goog", d4b.participant, null);
check("no-participant.platform", d4b.platform, "Google Meet");

// 4c. Ad AZ hərfi ilə başlayanda
const d4c = parseMeetingRequest("sabah saat 10:00-da Şahinlə 30 dəqiqəlik zoom görüş yarat");
check("az-letter.name", d4c.participant, "Şahin");

// 5. Event gövdəsi: attendees + Meet. Tarix həmişə gələcəkdə olmalıdır
// (keçmiş tarixə event qurmaq istisna atır), ona görə dinamik seçilir.
const FUTURE_DATE = new Date(Date.now() + 30 * 24 * 3600 * 1000)
  .toISOString()
  .slice(0, 10);
const body = buildCalendarEventBody({
  title: "Aysel ilə görüş",
  date: FUTURE_DATE,
  time: "10:30",
  duration: 45,
  participant: "Aysel",
  email: "aysel@example.com",
  platform: "Google Meet",
  location: null,
});
check("event.attendees", body.attendees, [{ email: "aysel@example.com" }]);
check("event.has-conference", Boolean(body.conferenceData), true);
check("event.timezone", body.start.timeZone, "Asia/Baku");

// 6. Fiziki görüşdə Meet linki yoxdur, location var
const bodyPhysical = buildCalendarEventBody({
  title: "Görüş",
  date: FUTURE_DATE,
  time: "10:30",
  duration: 30,
  participant: "Tural",
  email: "tural@example.com",
  platform: null,
  location: "Ofis",
});
check("physical.location", bodyPhysical.location, "Ofis");
check("physical.no-conference", bodyPhysical.conferenceData, undefined);

// 7. Demo event
const demo = buildDemoEvent({
  title: "Aysel ilə görüş",
  date: FUTURE_DATE,
  time: "10:30",
  duration: 45,
  participant: "Aysel",
  email: "aysel@example.com",
  platform: "Google Meet",
  location: null,
});
check("demo.flag", demo.demo, true);
check("demo.id-prefix", demo.id.startsWith("demo-"), true);
check("demo.meet", demo.hangoutLink.startsWith("https://meet.google.com/demo-"), true);

// 8. Validasiya
check("invalid.empty", getInvalidDetailsError({}), "Tarix, saat və müddət məlumatlarını yoxla.");
check(
  "invalid.ok",
  getInvalidDetailsError({ date: "2026-12-03", time: "10:30", duration: 30 }),
  null
);


// 9. Validator
const good = { title: "G", participant: "Aysel", date: "2026-12-03", time: "10:30", duration: 45, email: "a@b.co", platform: "Zoom" };
check("val.ok", validateMeetingDetails(good, { requireAll: true, rejectPast: true, now: NOW }), []);
check("val.bad-date", validateMeetingDetails({ ...good, date: "2026-02-31" }).length, 1);
check("val.bad-time", validateMeetingDetails({ ...good, time: "25:00" }).length, 1);
check("val.bad-duration", validateMeetingDetails({ ...good, duration: 0 }).length, 1);
check("val.bad-email", validateMeetingDetails({ ...good, email: "nope" }).length, 1);
check("val.bad-platform", validateMeetingDetails({ ...good, platform: "Skype" }).length, 1);
check("val.past", validateMeetingDetails({ ...good, date: "2026-11-01" }, { rejectPast: true, now: NOW }), ["Görüş vaxtı keçmişdə ola bilməz."]);
check("val.require-all", validateMeetingDetails({}, { requireAll: true }).length, 3);

// 9b. Müraciət: ad müraciətlə birlikdə tanınır
check("honorific.bey", parseMeetingRequest("sabah saat 10-da Qafar bəylə zoom görüş").participant, "Qafar bəy");
check("honorific.xanim", parseMeetingRequest("sabah saat 10-da Aysel xanımla zoom görüş").participant, "Aysel xanım");

// Adın sonu -la/-lə olanda ("Leyla") şəkilçi kimi kəsilməməlidir
const leyla = parseMeetingRequest("sabah saat 11:00-da Leyla ilə 30 dəqiqəlik Google Meet görüşü yarat");
check("name.leyla-participant", leyla.participant, "Leyla");
check("name.leyla-title", leyla.title, "Leyla ilə görüş");
check("name.ayla", parseMeetingRequest("Ayla ilə sabah saat 10-da görüş").participant, "Ayla");
check("name.suffix-still-works", parseMeetingRequest("3 dekabr saat 10:30-da Aysellə 45 dəqiqəlik görüş yarat").participant, "Aysel");
check("name.email-not-a-name", parseMeetingRequest("leyla@example.com").participant, null);
const afterEmail = updateMeetingDetails({ participant: "Leyla", email: null }, "leyla@example.com");
check("update.email-keeps-participant", [afterEmail.participant, afterEmail.email], ["Leyla", "leyla@example.com"]);

// AI ad verib başlıq verməyəndə başlıq AI-nin adından qurulur (fetch və açar müvəqqəti saxtalaşdırılır)
{
  const realFetch = globalThis.fetch;
  const hadKey = process.env.OPENROUTER_API_KEY;
  process.env.OPENROUTER_API_KEY = "test-key";
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
      choices: [{ message: { content: '{"title":null,"date":"2026-12-03","time":"11:00","duration":30,"participant":"Leyla","email":null,"platform":"Google Meet","location":null}' } }],
    }),
  });
  try {
    const smart = await parseMeetingSmart("sabah saat 11:00-da Leyla ilə 30 dəqiqəlik Google Meet görüşü yarat");
    check("ai.source", smart.source, "ai");
    check("ai.title-from-ai-participant", smart.details.title, "Leyla ilə görüş");
  } finally {
    globalThis.fetch = realFetch;
    if (hadKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = hadKey;
  }
}
check("honorific.title", parseMeetingRequest("sabah saat 10-da Qafar bəylə zoom görüş").title, "Qafar bəy ilə görüş");
check("honorific.spaced", parseMeetingRequest("sabah saat 10-da Qafar bəy ilə görüş").participant, "Qafar bəy");
check("honorific.ascii", parseMeetingRequest("sabah saat 10-da Qafar beyle zoom gorus").participant, "Qafar bəy");
check("az-letter.ascii-ile", parseMeetingRequest("sabah saat 12-de Tural ile gorus").participant, "Tural");

// 9c. Kontekst: fiziki ünvanda e-poçt soruşulmur; e-poçt axırıncı sualdır
check("ctx.location-skips-email", getMissingDetails({ date: "2026-12-03", time: "10:30", duration: 30, participant: "Tural", location: "Ofis" }), []);
check("ctx.online-asks-email", getMissingDetails({ date: "2026-12-03", time: "10:30", duration: 30, participant: "Aysel", platform: "Zoom" }), ["İştirakçının e-poçt ünvanı nədir? (dəvət üçün)"]);
const allMissing = getMissingDetails({});
check("ctx.order-first", allMissing[0], "Görüş hansı tarixdə olacaq?");
check("ctx.order-last", allMissing[allMissing.length - 1], "İştirakçının e-poçt ünvanı nədir? (dəvət üçün)");

// 9d. Niyyət təsnifatı (qaydalar). NOW: Bakıda 2026-11-29.
check("norm.az", normalizeAz("Sabahkı Görüşlərim"), "sabahki goruslerim");
check("norm.dotted-i", normalizeAz("İştirakçı"), "istirakci");
check("filter.tomorrow", parseDateFilter("sabahki goruslerim", NOW), "2026-11-30");
check("filter.today", parseDateFilter("bugünkü görüşlərim", NOW), "2026-11-29");
check("filter.day-after", parseDateFilter("birisi günkü görüşlər", NOW), "2026-12-01");
check("filter.explicit", parseDateFilter("5 dekabr görüşləri", NOW), "2026-12-05");
check("filter.none", parseDateFilter("görüşlərim", NOW), null);

const cls = (text, context) => classifyIntentRules(text, context || {}, NOW);
check("intent.list-ascii", cls("sabahki goruslerim").intent, "list");
check("intent.list-az", cls("sabahkı görüşlərim").intent, "list");
check("intent.list-filter", cls("sabahki goruslerim").dateFilter, "2026-11-30");
check("intent.edit", cls("2-ci görüşü saat 5-ə keçir").intent, "edit");
check("intent.edit-index", cls("2-ci görüşü saat 5-ə keçir").targetIndex, 2);
check("intent.delete", cls("Aysellə görüşü sil").intent, "delete");
check("intent.delete-tehsil", cls("təhsil haqqında görüş"), { intent: "create", dateFilter: null, targetIndex: null, targetLast: false, source: "rules" });
check("intent.create", cls("Sabah saat 10-da Elvinlə görüş təyin et").intent, "create");
check("intent.other", cls("salam").intent, "other");
check("intent.awaiting-ordinal", cls("2-ci", { awaitingTarget: "delete" }).intent, "delete");
check("intent.awaiting-name", cls("Aysel", { awaitingTarget: "edit" }).intent, "edit");
check("intent.awaiting-new", cls("Sabah saat 10-da görüş yarat", { awaitingTarget: "delete" }).intent, "create");
check("intent.awaiting-list", cls("görüşlərim", { awaitingTarget: "delete" }).intent, "list");
check("intent.confirm-ctx", cls("bəli", { pendingAction: true }).intent, "confirm");
check("intent.cancel-ctx", cls("ləğv et", { pendingAction: true }).intent, "cancel");

// AI təsnifatı (fetch və açar müvəqqəti saxtalaşdırılır)
{
  const realFetch = globalThis.fetch;
  const hadKey = process.env.OPENROUTER_API_KEY;
  process.env.OPENROUTER_API_KEY = "test-key";
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
      choices: [{ message: { content: '{"intent":"list","dateFilter":"2026-11-30","targetIndex":null,"targetLast":false}' } }],
    }),
  });
  try {
    const smart = await classifyIntentSmart("sabahki goruslerim", {}, NOW);
    check("intent.ai-source", smart.source, "ai");
    check("intent.ai-intent", smart.intent, "list");
    check("intent.ai-filter", smart.dateFilter, "2026-11-30");
  } finally {
    globalThis.fetch = realFetch;
    if (hadKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = hadKey;
  }
}
{
  // AI cavabı yararsızdırsa qaydalara qayıdır
  const realFetch = globalThis.fetch;
  const hadKey = process.env.OPENROUTER_API_KEY;
  process.env.OPENROUTER_API_KEY = "test-key";
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content: "not json" } }] }),
  });
  try {
    const smart = await classifyIntentSmart("sabahki goruslerim", {}, NOW);
    check("intent.ai-fallback", [smart.source, smart.intent], ["rules", "list"]);
  } finally {
    globalThis.fetch = realFetch;
    if (hadKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = hadKey;
  }
}

// 10. HTTP: validasiya və auth (Firestore tələb olunmur).
// Mühit TCP dinləməyə icazə vermirsə (sandbox) bu bölmə keçilir.
const server = createApp().listen(0);
await new Promise((resolve) => {
  server.on("listening", resolve);
  server.on("error", resolve);
});
const HTTP_UP = server.listening;
if (!HTTP_UP) {
  console.log("SKIP  http.* (mühit TCP dinləməyə icazə vermir)");
}
const base = `http://localhost:${HTTP_UP ? server.address().port : 0}`;
if (HTTP_UP) {
const call = async (method, path, body, headers = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
};

{
  // Açar təsadüfən quruludursa intent testi AI-yə getməsin — qaydalar yoxlanılır.
  const hadKey = process.env.OPENROUTER_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  try {
    const r = await call("POST", "/api/meetings/intent", { text: "sabahki goruslerim" });
    check("http.intent-status", r.status, 200);
    check("http.intent-body", [r.json.intent, r.json.source], ["list", "rules"]);
    check("http.intent-empty", (await call("POST", "/api/meetings/intent", { text: "  " })).status, 400);
  } finally {
    if (hadKey !== undefined) process.env.OPENROUTER_API_KEY = hadKey;
  }
}
check("http.create-past", (await call("POST", "/api/meetings", { details: { ...good, date: "2020-01-01" }, demo: true })).status, 400);
check("http.create-bad-email", (await call("POST", "/api/meetings", { details: { ...good, date: "2099-01-01", email: "x" }, demo: true })).json.errors, ["E-poçt ünvanı yanlışdır."]);
check("http.create-demo-ok", (await call("POST", "/api/meetings", { details: { ...good, date: "2099-01-01" }, demo: true })).status, 201);
check("http.bad-json", (await call("POST", "/api/meetings", "{oops")).status, 400);
check("http.get-id-noauth", (await call("GET", "/api/meetings/abc")).status, 401);
check("http.put-noauth", (await call("PUT", "/api/meetings/abc", { time: "11:00" })).status, 401);
check("http.delete-noauth", (await call("DELETE", "/api/meetings/abc")).status, 401);
{
  const r = await fetch(`http://localhost:${server.address().port}/health`);
  check("security.helmet-nosniff", r.headers.get("x-content-type-options"), "nosniff");
  check("security.helmet-no-powered-by", r.headers.get("x-powered-by"), null);
  const a = await fetch(`http://localhost:${server.address().port}/api/meetings/abc`);
  check("security.ratelimit-header", a.headers.has("ratelimit"), true);
}
// Swagger: bütün endpoint-lər və 429 cavabı sənədləşdirilib
{
  const spec = await (await fetch(`http://localhost:${server.address().port}/api-docs.json`)).json();
  const need = [
    ["/health", ["get"]],
    ["/api/meetings/parse", ["post"]],
    ["/api/meetings/parse/update", ["post"]],
    ["/api/meetings/intent", ["post"]],
    ["/api/meetings", ["get", "post"]],
    ["/api/meetings/{id}", ["get", "put", "delete"]],
  ];
  for (const [path, methods] of need) {
    for (const m of methods) {
      check(`openapi.has-${m}-${path}`, Boolean(spec.paths[path]?.[m]), true);
      if (path !== "/health") {
        check(`openapi.429-${m}-${path}`, Boolean(spec.paths[path][m].responses?.["429"]), true);
      }
    }
  }
  check("openapi.servers-production-first", spec.servers[0].url.startsWith("https://"), true);
  check("openapi.servers-has-local", spec.servers.some((x) => x.url === "http://localhost:3001"), true);
  check("openapi.429-component", Boolean(spec.components.responses?.TooManyRequests), true);
}
check("http.unknown-route", (await call("GET", "/nope")).status, 404);

// Firebase Admin qoşulmayıb + token var: 401 yox, 503 (frontend lokal Firestore rejiminə keçsin)
const noAdmin = await call("GET", "/api/meetings", undefined, { Authorization: "Bearer fake-token" });
check("http.list-no-firestore-503", [noAdmin.status, Boolean(noAdmin.json.error)], [503, true]);

server.close();
}

if (failures > 0) {
  console.log(`${failures} test FAILED`);
  process.exitCode = 1;
} else {
  console.log("ALL TESTS PASSED");
}
