import {
  detectCorrections,
  detectExplicitSkips,
  detectSkippedField,
  formatAzDate,
  formatTimeRange,
  getMissingDetails,
  getMissingList,
  isBareSkip,
  isCancelIntent,
  isConfirmIntent,
  parseMeetingRequest as parseMeetingRequestAt,
  REQUIRED_FIELDS,
} from "./src/services/meetingParser.js";
import {
  CALENDAR_TOKEN_KEY,
  clearCalendarToken,
  loadCalendarToken,
  saveCalendarToken,
} from "./src/services/calendarToken.js";
import {
  buildCalendarPatch,
  hasRealCalendarEvent,
  syncCalendarDelete,
  syncCalendarUpdate,
} from "./src/services/calendarSync.js";
import {
  isValidEmail,
  validateMeetingForm,
} from "./src/services/validation.js";
import {
  createChat,
  deriveTitle,
  getMemoryStore,
  loadChatStore,
  loadHistoryEnabled,
  saveChatStore,
  saveHistoryEnabled,
  setMemoryStore,
} from "./src/services/chatHistory.js";

import { parseDurationAnswer } from "./src/services/meetingParser.js";

// Sabit vaxt: Bakıda 29.11.2026 00:30.
const NOW = new Date("2026-11-28T20:30:00Z");
const parseMeetingRequest = (text) => parseMeetingRequestAt(text, NOW);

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

// Müddət sualına qısa cavablar
check("duration-answer.bare-45", parseDurationAnswer("45"), 45);
check("duration-answer.minutes", parseDurationAnswer("45 dəqiqə"), 45);
check("duration-answer.dq", parseDurationAnswer("30 dq"), 30);
check("duration-answer.1-saat", parseDurationAnswer("1 saat"), 60);
check("duration-answer.bir-saat", parseDurationAnswer("bir saat"), 60);
check("duration-answer.1.5-saat", parseDurationAnswer("1,5 saat"), 90);
check("duration-answer.yarim-saat", parseDurationAnswer("yarım saat"), 30);
check("duration-answer.trailing-dot", parseDurationAnswer("60."), 60);
check("duration-answer.too-small", parseDurationAnswer("2"), null);
check("duration-answer.too-big", parseDurationAnswer("999"), null);
check("duration-answer.text", parseDurationAnswer("bilmirəm"), null);
check("duration-answer.empty", parseDurationAnswer(""), null);

// 1. Müraciət
check(
  "honorific.bey",
  parseMeetingRequest("sabah saat 10-da Qafar bəylə zoom görüş").participant,
  "Qafar bəy"
);
check(
  "honorific.xanim",
  parseMeetingRequest("sabah saat 10-da Aysel xanımla zoom görüş").participant,
  "Aysel xanım"
);
// Adın sonu -la/-lə olanda ("Leyla") şəkilçi kimi kəsilməməlidir
check(
  "name.leyla-participant",
  parseMeetingRequest("sabah saat 11:00-da Leyla ilə 30 dəqiqəlik Google Meet görüşü yarat").participant,
  "Leyla"
);
check(
  "name.leyla-title",
  parseMeetingRequest("sabah saat 11:00-da Leyla ilə 30 dəqiqəlik Google Meet görüşü yarat").title,
  "Leyla ilə görüş"
);
check(
  "name.ayla",
  parseMeetingRequest("Ayla ilə sabah saat 10-da görüş").participant,
  "Ayla"
);
check(
  "name.suffix-still-works",
  parseMeetingRequest("3 dekabr saat 10:30-da Aysellə 45 dəqiqəlik görüş yarat").participant,
  "Aysel"
);
check(
  "honorific.title",
  parseMeetingRequest("sabah saat 10-da Qafar bəylə zoom görüş").title,
  "Qafar bəy ilə görüş"
);
check(
  "honorific.ascii",
  parseMeetingRequest("sabah saat 10-da Qafar beyle zoom gorus").participant,
  "Qafar bəy"
);
check(
  "az-letter.ascii-ile",
  parseMeetingRequest("sabah saat 12-de Tural ile gorus").participant,
  "Tural"
);

// 2. Kontekstli suallar
check(
  "ctx.location-skips-email",
  getMissingDetails({
    date: "2026-12-03",
    time: "10:30",
    duration: 30,
    participant: "Tural",
    location: "Ofis",
  }),
  []
);
check(
  "ctx.online-asks-email",
  getMissingDetails({
    date: "2026-12-03",
    time: "10:30",
    duration: 30,
    participant: "Aysel",
    platform: "Zoom",
  }),
  ["İştirakçının e-poçt ünvanı nədir? (dəvət üçün)"]
);
check(
  "ctx.order",
  getMissingList({}).map((item) => item.field),
  ["date", "time", "duration", "participant", "place", "email"]
);
check(
  "ctx.skipped-filtered",
  getMissingList({}, ["email", "place"]).map((item) => item.field),
  ["date", "time", "duration", "participant"]
);
check("ctx.required", REQUIRED_FIELDS, ["date", "time", "duration"]);

// 3. Keçmək istəyi
check("skip.bare-yox", isBareSkip("yox"), true);
check("skip.bare-punct", isBareSkip("Yox."), true);
check("skip.bare-kec", isBareSkip("keç"), true);
check("skip.bare-no", isBareSkip("sabah"), false);
check("skip.bare-name", isBareSkip("Aysel"), false);
check(
  "skip.explicit-email",
  detectSkippedField("email yoxdur", "participant"),
  "email"
);
check(
  "skip.explicit-multi",
  detectExplicitSkips("email və ünvan lazım deyil"),
  ["email", "place"]
);
check(
  "skip.pending-fallback",
  detectSkippedField("fərqi yoxdur", "place"),
  "place"
);
check("skip.none", detectSkippedField("Aysel", "participant"), null);

// 4. Ləğv və təsdiq
check("cancel.phrase", isCancelIntent("ləğv et"), true);
check("cancel.phrase-punct", isCancelIntent("Ləğv et."), true);
check("cancel.sentence", isCancelIntent("Görüşü ləğv et"), true);
check("cancel.no", isCancelIntent("sabah"), false);
check("cancel.name", isCancelIntent("Aysel"), false);
check("confirm.beli", isConfirmIntent("bəli"), true);
check("confirm.ok", isConfirmIntent("ok"), true);
check("confirm.phrase", isConfirmIntent("Təsdiq et"), true);
check("confirm.no", isConfirmIntent("sabah"), false);

// 5. Düzəlişlər
check(
  "fix.time",
  detectCorrections("saat 5 olsun", { time: "10:00" }),
  ["time"]
);
check("fix.unfilled", detectCorrections("sabah", { date: null }), []);
// E-poçt cavabı ("leyla@example.com") iştirakçını düzəliş kimi silməməlidir
check(
  "fix.email-answer-keeps-participant",
  detectCorrections("leyla@example.com", { participant: "Leyla", email: null }),
  []
);
check("fix.beli", detectCorrections("bəli", { participant: "Aysel" }), []);
check(
  "fix.participant",
  detectCorrections("Qafar olsun", { participant: "Aysel" }),
  ["participant"]
);
check("fix.no-text", detectCorrections("", { time: "10:00" }), []);

// 8. Tarix formatı
check("date.az", formatAzDate("2026-12-03"), "3 dekabr, cümə axşamı");
check("date.invalid", formatAzDate("sabah"), "sabah");
check("date.unreal", formatAzDate("2026-02-31"), "2026-02-31");
check("range.basic", formatTimeRange("10:30", 45), "10:30 - 11:15");
check("range.midnight", formatTimeRange("23:50", 20), "23:50 - 00:10");
check("range.invalid", formatTimeRange("x", 30), "x");

// 6. Təqvim tokeni (node-da localStorage yoxdur — yaddaş stəbi)
const memStore = new Map();
globalThis.localStorage = {
  getItem: (key) => (memStore.has(key) ? memStore.get(key) : null),
  setItem: (key, value) => memStore.set(key, String(value)),
  removeItem: (key) => memStore.delete(key),
};

check("token.save-bool", saveCalendarToken("tok-123"), true);
check("token.roundtrip", loadCalendarToken(), "tok-123");

const realNow = Date.now;
Date.now = () => realNow() + 61 * 60 * 1000;
check("token.expired", loadCalendarToken(), null);
check(
  "token.expired-removed",
  memStore.has(CALENDAR_TOKEN_KEY),
  false
);
Date.now = realNow;

memStore.set(CALENDAR_TOKEN_KEY, "{sinmis-json");
check("token.corrupt", loadCalendarToken(), null);

saveCalendarToken("tok-456");
clearCalendarToken();
check("token.cleared", loadCalendarToken(), null);

// 7. Form validasiyaları
check("email.valid", isValidEmail("aysel@example.com"), true);
check("email.invalid", isValidEmail("nope"), false);
check("email.empty", isValidEmail(""), false);

const goodForm = {
  title: "G",
  date: "2026-12-03",
  time: "10:30",
  duration: 45,
  participant: "Aysel",
  email: "a@b.co",
};
check("form.ok", validateMeetingForm(goodForm), null);
check(
  "form.no-date",
  validateMeetingForm({ ...goodForm, date: null }),
  "Tarix tələb olunur."
);
check(
  "form.bad-date",
  validateMeetingForm({ ...goodForm, date: "2026-02-31" }),
  "Tarix YYYY-MM-DD formatında və real olmalıdır."
);
check(
  "form.bad-time",
  validateMeetingForm({ ...goodForm, time: "25:00" }),
  "Saat HH:mm formatında olmalıdır."
);
check(
  "form.bad-duration",
  validateMeetingForm({ ...goodForm, duration: 0 }),
  "Müddət 1 ilə 1440 dəqiqə arasında tam ədəd olmalıdır."
);
check(
  "form.bad-email",
  validateMeetingForm({ ...goodForm, email: "x" }),
  "E-poçt ünvanı yanlışdır."
);
check(
  "form.long-title",
  validateMeetingForm({ ...goodForm, title: "x".repeat(121) }),
  "Başlıq ən çox 120 simvol ola bilər."
);

// 9. Söhbət tarixçəsi (localStorage stəbi yuxarıda qurulub)
const chatA = createChat();
check("chat.shape", Array.isArray(chatA.messages) && chatA.skipped.length, 0);
check(
  "chat.title-empty",
  deriveTitle(chatA.messages),
  "Yeni söhbət"
);
check(
  "chat.title-first-user",
  deriveTitle([
    { role: "assistant", kind: "text", text: "Salam" },
    { role: "user", kind: "text", text: "Sabah görüş təyin et" },
  ]),
  "Sabah görüş təyin et"
);
check(
  "chat.title-truncated",
  deriveTitle([{ role: "user", kind: "text", text: "x".repeat(50) }]).length,
  37
);

const withTimestamp = createChat();
withTimestamp.messages = [
  { id: "m1", role: "assistant", kind: "meetings", meetings: [{ id: "g1", createdAt: { toMillis: () => 1700000000000 } }] },
];
check(
  "chat.save-load",
  (() => {
    saveChatStore({ activeChatId: withTimestamp.id, chats: [withTimestamp] });
    const loaded = loadChatStore();
    return loaded.chats[0].messages[0].meetings[0].createdAt;
  })(),
  1700000000000
);

const staleActive = createChat();
check(
  "chat.stale-active-fallback",
  (() => {
    saveChatStore({ activeChatId: "yoxdur", chats: [staleActive] });
    return loadChatStore().activeChatId;
  })(),
  staleActive.id
);

memStore.set("voicemeet-chats-v1", "{sinmis");
check("chat.corrupt", loadChatStore(), null);

const many = Array.from({ length: 55 }, (_, index) => ({
  ...createChat(),
  updatedAt: index,
}));
saveChatStore({ activeChatId: many[0].id, chats: many });
check("chat.cap", loadChatStore().chats.length, 50);

saveChatStore({ activeChatId: null, chats: [] });
check("chat.empty-roundtrip", loadChatStore(), {
  activeChatId: null,
  chats: [],
});

// 10. Keçmiş açarı + sessiya keşi
memStore.delete("voicemeet-history");
check("history.default-on", loadHistoryEnabled(), true);
saveHistoryEnabled(false);
check("history.roundtrip-off", loadHistoryEnabled(), false);
saveHistoryEnabled(true);
check("history.roundtrip-on", loadHistoryEnabled(), true);
memStore.set("voicemeet-history", "xyz");
check("history.corrupt-on", loadHistoryEnabled(), true);

check("memory.empty", getMemoryStore(), null);
const memState = { activeChatId: "c1", chats: [{ id: "c1" }] };
setMemoryStore(memState);
check("memory.roundtrip", getMemoryStore(), memState);

// Calendar sinxronizasiyası (fetch əvəzinə saxta cavablarla)
const realMeeting = {
  id: "m1",
  title: "Aysel ilə görüş",
  date: "2099-01-01",
  time: "15:00",
  duration: 60,
  email: null,
  platform: null,
  location: "Ofis",
  status: "created",
  calendarEventId: "evt123",
};
const fakeFetch = (status, calls) => async (url, init) => {
  calls.push({ url, init });
  return { ok: status >= 200 && status < 300, status, json: async () => ({}) };
};

check("sync.real-event", hasRealCalendarEvent(realMeeting), true);
check("sync.demo-status-skipped", hasRealCalendarEvent({ ...realMeeting, status: "demo" }), false);
check("sync.demo-id-skipped", hasRealCalendarEvent({ ...realMeeting, calendarEventId: "demo-x" }), false);
check("sync.no-event-id", hasRealCalendarEvent({ ...realMeeting, calendarEventId: null }), false);

const patchTime = buildCalendarPatch(realMeeting, { time: "16:00" });
check("sync.patch-start", patchTime.start.dateTime, "2099-01-01T12:00:00.000Z");
check("sync.patch-end", patchTime.end.dateTime, "2099-01-01T13:00:00.000Z");
check("sync.patch-only-time", Object.keys(patchTime), ["start", "end"]);
check("sync.patch-title", buildCalendarPatch(realMeeting, { title: "Yeni" }).summary, "Yeni");
check(
  "sync.patch-meet-conference",
  Boolean(buildCalendarPatch(realMeeting, { platform: "Google Meet", location: null }).conferenceData),
  true
);

{
  const calls = [];
  const r = await syncCalendarUpdate(realMeeting, { time: "16:00" }, { token: "tok", fetchImpl: fakeFetch(200, calls) });
  check("sync.update-ok", r.status, "ok");
  check("sync.update-method", calls[0].init.method, "PATCH");
  check("sync.update-auth", calls[0].init.headers.Authorization, "Bearer tok");
  check("sync.update-url", calls[0].url.includes("/events/evt123?"), true);
}
{
  const calls = [];
  const r = await syncCalendarUpdate(realMeeting, { time: "16:00" }, { token: null, fetchImpl: fakeFetch(200, calls) });
  check("sync.update-no-token", r.status, "no-token");
  check("sync.update-no-token-no-call", calls.length, 0);
}
{
  const calls = [];
  const r = await syncCalendarUpdate(realMeeting, { participant: "Elvin" }, { token: "tok", fetchImpl: fakeFetch(200, calls) });
  check("sync.update-non-calendar-field", r.status, "skipped");
  check("sync.update-non-calendar-no-call", calls.length, 0);
}
{
  const calls = [];
  const r = await syncCalendarUpdate({ ...realMeeting, status: "demo" }, { time: "16:00" }, { token: "tok", fetchImpl: fakeFetch(200, calls) });
  check("sync.update-demo-skipped", [r.status, calls.length], ["skipped", 0]);
}
{
  const r = await syncCalendarUpdate(realMeeting, { time: "16:00" }, { token: "tok", fetchImpl: fakeFetch(401, []) });
  check("sync.update-expired-token", r.status, "error");
  check("sync.update-expired-message", r.message.includes("yenidən qoşun"), true);
}
{
  const r = await syncCalendarUpdate(realMeeting, { time: "16:00" }, { token: "tok", fetchImpl: async () => { throw new TypeError("network"); } });
  check("sync.update-network-error", r.status, "error");
}
{
  const calls = [];
  const r = await syncCalendarDelete(realMeeting, { token: "tok", fetchImpl: fakeFetch(204, calls) });
  check("sync.delete-ok", [r.status, calls[0].init.method], ["ok", "DELETE"]);
  check("sync.delete-404-is-ok", (await syncCalendarDelete(realMeeting, { token: "tok", fetchImpl: fakeFetch(404, []) })).status, "ok");
  check("sync.delete-410-is-ok", (await syncCalendarDelete(realMeeting, { token: "tok", fetchImpl: fakeFetch(410, []) })).status, "ok");
  check("sync.delete-500-error", (await syncCalendarDelete(realMeeting, { token: "tok", fetchImpl: fakeFetch(500, []) })).status, "error");
  check("sync.delete-no-token", (await syncCalendarDelete(realMeeting, { token: null, fetchImpl: fakeFetch(204, []) })).status, "no-token");
  check("sync.delete-demo-skipped", (await syncCalendarDelete({ ...realMeeting, status: "demo" }, { token: "tok", fetchImpl: fakeFetch(204, []) })).status, "skipped");
}

if (failures > 0) {
  console.log(`${failures} test FAILED`);
  process.exitCode = 1;
} else {
  console.log("ALL TESTS PASSED");
}
