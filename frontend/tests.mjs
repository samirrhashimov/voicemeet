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
import {
  bakuTodayIso,
  fetchCalendarEvents,
  formatMeetingsText,
  getUpcoming,
  mergeMeetings,
  normalizeCalendarEvents,
  splitBakuDateTime,
} from "./src/services/calendarRead.js";
import {
  classifyLocal,
  describeChanges,
  findTargetMeeting,
  isDeleteIntent,
  isEditIntent,
  isListIntent,
  normalizeAz,
  parseEditChanges,
  parseListDateFilter,
  parseMeetingReference,
  parseOrdinal,
} from "./src/services/chatCommands.js";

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

// 11. Təqvim oxuma (calendarRead)
check("cal.split-baku", splitBakuDateTime("2026-12-05T10:00:00+04:00"), {
  date: "2026-12-05",
  time: "10:00",
});
check("cal.split-utc", splitBakuDateTime("2026-12-05T06:00:00.000Z"), {
  date: "2026-12-05",
  time: "10:00",
});
check("cal.split-invalid", splitBakuDateTime("x"), {
  date: null,
  time: null,
});

const calItem = {
  id: "evt1",
  status: "confirmed",
  summary: "Aysel ilə görüş",
  start: { dateTime: "2026-12-05T10:00:00+04:00" },
  end: { dateTime: "2026-12-05T11:00:00+04:00" },
  location: "Ofis",
  hangoutLink: "https://meet.google.com/abc",
  htmlLink: "https://calendar.google.com/e",
  attendees: [
    { email: "me@x.com", self: true },
    { email: "aysel@x.com", displayName: "Aysel" },
  ],
};
const calAllDay = {
  id: "evt2",
  status: "confirmed",
  summary: "Bayram",
  start: { date: "2026-12-31" },
  end: { date: "2027-01-01" },
};
const calCancelled = {
  ...calItem,
  id: "evt3",
  status: "cancelled",
};
const [normCal] = normalizeCalendarEvents([calItem, calAllDay, calCancelled]);
check("cal.normalize-count", normalizeCalendarEvents([calItem, calAllDay, calCancelled]).length, 1);
check("cal.normalize-id", normCal.id, "cal-evt1");
check("cal.normalize-event-id", normCal.calendarEventId, "evt1");
check("cal.normalize-date", [normCal.date, normCal.time], ["2026-12-05", "10:00"]);
check("cal.normalize-duration", normCal.duration, 60);
check("cal.normalize-person", [normCal.participant, normCal.email], ["Aysel", "aysel@x.com"]);
check("cal.normalize-source", normCal.source, "calendar");

const dbMeeting = {
  id: "m1",
  title: "Aysel ilə görüş",
  date: "2026-12-05",
  time: "10:00",
  duration: 60,
  calendarEventId: "evt1",
};
check("cal.merge-dedupe", mergeMeetings([dbMeeting], [normCal]).length, 1);
check("cal.merge-keeps-db", mergeMeetings([dbMeeting], [normCal])[0].id, "m1");
check("cal.merge-source-db", mergeMeetings([dbMeeting], [normCal])[0].source, "db");
check(
  "cal.merge-keeps-both",
  mergeMeetings([dbMeeting], [{ ...normCal, calendarEventId: "evt9", id: "cal-evt9" }]).length,
  2
);

const timeList = [
  { id: "past", date: "2026-11-01", time: "10:00" },
  { id: "late", date: "2026-12-06", time: "10:00" },
  { id: "early", date: "2026-12-05", time: "10:00" },
];
const upcomingFixed = getUpcoming(timeList, new Date("2026-12-01T00:00:00+04:00"));
check("cal.upcoming-ids", upcomingFixed.map((m) => m.id), ["early", "late"]);
check(
  "cal.upcoming-limit",
  getUpcoming(timeList, new Date("2026-12-01T00:00:00+04:00"), 1).length,
  1
);

check(
  "cal.text-empty",
  formatMeetingsText([]).includes("yoxdur"),
  true
);
const calText = formatMeetingsText([
  { title: "Aysel ilə görüş", date: "2026-12-05", time: "10:00", duration: 60, location: "Ofis" },
  { title: "Elvin ilə görüş", date: "2026-12-06", time: "15:00", duration: 30, platform: "Zoom" },
]);
check("cal.text-head", calText.split("\n")[0], "Yaxınlaşan görüşlərin (2):");
check("cal.text-numbered", calText.includes("1. Aysel ilə görüş"), true);
check("cal.text-place", calText.includes("Ofis"), true);
check("cal.text-no-hint", calText.includes("Düzəliş üçün"), false);
check(
  "cal.text-offline-note",
  formatMeetingsText([{ title: "G", date: "2026-12-05", time: "10:00" }], {
    calendarConnected: false,
  }).includes("qoşulmayıb"),
  true
);

{
  const okFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ items: [calItem] }),
  });
  const items = await fetchCalendarEvents("tok", { fetchImpl: okFetch });
  check("cal.fetch-ok", items.length, 1);
  const denied = await fetchCalendarEvents("tok", {
    fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({}) }),
  }).then(
    () => "no-throw",
    (err) => err.message
  );
  check("cal.fetch-401", denied.includes("yenidən qoşun"), true);
  const netErr = await fetchCalendarEvents("tok", {
    fetchImpl: async () => {
      throw new TypeError("down");
    },
  }).then(
    () => "no-throw",
    (err) => err.message
  );
  check("cal.fetch-network", netErr.includes("qoşulmaq mümkün olmadı"), true);
  const noToken = await fetchCalendarEvents(null).then(
    () => "no-throw",
    (err) => err.message
  );
  check("cal.fetch-no-token", noToken.includes("qoşulmayıb"), true);
}

// 12. Chat düzəliş/silmə əmrləri (chatCommands)
check("cmd.edit-basic", isEditIntent("2-ci görüşü saat 5-ə keçir"), true);
check("cmd.edit-name", isEditIntent("Aysellə görüşün saatını dəyiş"), true);
check("cmd.edit-olsun", isEditIntent("Aysellə görüş sabah olsun"), true);
check(
  "cmd.edit-not-create",
  isEditIntent("Sabah saat 10-da Elvinlə görüş təyin et"),
  false
);
check("cmd.edit-no-cue", isEditIntent("saat 5-ə keçir"), false);
check("cmd.delete-basic", isDeleteIntent("Aysellə görüşü sil"), true);
check("cmd.delete-legv", isDeleteIntent("Görüşü ləğv et"), true);
check("cmd.delete-numbered", isDeleteIntent("2-ci görüşü poz"), true);
check("cmd.delete-tehsil", isDeleteIntent("təhsil haqqında görüş"), false);
check("cmd.delete-no-cue", isDeleteIntent("sil"), false);
check("cmd.delete-not-create", isDeleteIntent("Sabah görüş yarat"), false);

check("cmd.ordinal-dash", parseOrdinal("2-ci görüşü sil"), 2);
check("cmd.ordinal-nomreli", parseOrdinal("3 nömrəli görüş"), 3);
check("cmd.ordinal-word", parseOrdinal("ikinci görüşü dəyiş"), 2);
check("cmd.ordinal-time-not-ref", parseOrdinal("saat 5-ə keçir"), null);

check(
  "cmd.ref-index",
  parseMeetingReference("2-ci görüşü saat 5-ə keçir").index,
  2
);
check(
  "cmd.ref-participant",
  parseMeetingReference("Aysellə görüşü sil").participant,
  "Aysel"
);

const cmdList = [
  { id: "g1", title: "Aysel ilə görüş", participant: "Aysel", date: "2026-12-05" },
  { id: "g2", title: "Elvin ilə görüş", participant: "Elvin", date: "2026-12-06" },
  { id: "g3", title: "Aysel ilə iclas", participant: "Aysel", date: "2026-12-07" },
];
check(
  "cmd.find-index",
  findTargetMeeting(cmdList, { index: 2 }).meeting.id,
  "g2"
);
check(
  "cmd.find-index-missing",
  findTargetMeeting(cmdList, { index: 9 }).meeting,
  null
);
check(
  "cmd.find-name",
  findTargetMeeting(cmdList, { participant: "Elvin" }).meeting.id,
  "g2"
);
check(
  "cmd.find-ambiguous",
  findTargetMeeting(cmdList, { participant: "Aysel" }).candidates.length,
  2
);
check(
  "cmd.find-name-date",
  findTargetMeeting(cmdList, { participant: "Aysel", date: "2026-12-07" }).meeting.id,
  "g3"
);
check(
  "cmd.find-none",
  findTargetMeeting(cmdList, {}).meeting,
  null
);

const editTarget = {
  title: "Aysel ilə görüş",
  date: "2026-12-05",
  time: "10:00",
  duration: 60,
  participant: "Aysel",
  email: null,
  platform: null,
  location: "Ofis",
};
check(
  "cmd.changes-time",
  parseEditChanges("2-ci görüşü saat 5-ə keçir", editTarget),
  { time: "17:00" }
);
check(
  "cmd.changes-platform-excludes-location",
  parseEditChanges("Görüşü zooma keçir", editTarget),
  { platform: "Zoom", location: null }
);
check("cmd.changes-none", parseEditChanges("2-ci görüş", editTarget), {});
check(
  "cmd.describe",
  describeChanges({ time: "17:00", duration: 45 }),
  "saat: 17:00, müddət: 45 dəq"
);

// 13. Niyyət təsnifatı (normalizasiya + siyahı + kontekst)
check("norm.az", normalizeAz("Sabahkı Görüşlərim"), "sabahki goruslerim");
check("norm.dotted-i", normalizeAz("İştirakçı"), "istirakci");
check("norm.ascii-same", normalizeAz("sabahki goruslerim"), "sabahki goruslerim");

check("list.ascii", isListIntent("sabahki goruslerim"), true);
check("list.az", isListIntent("sabahkı görüşlərim"), true);
check("list.teqvim", isListIntent("teqvimi goster"), true);
check(
  "list.not-create",
  isListIntent("Sabah saat 10-da Elvinlə görüş təyin et"),
  false
);
check("list.not-delete", isListIntent("2-ci görüşü sil"), false);

// NOW: Bakıda 2026-11-29 → sabah 2026-11-30.
check(
  "filter.tomorrow",
  parseListDateFilter("sabahki goruslerim", NOW),
  "2026-11-30"
);
check(
  "filter.today",
  parseListDateFilter("bugünkü görüşlərim", NOW),
  "2026-11-29"
);
check(
  "filter.explicit",
  parseListDateFilter("5 dekabr görüşləri", NOW),
  "2026-12-05"
);
check("filter.none", parseListDateFilter("görüşlərim", NOW), null);

const cls = (text, context) => classifyLocal(text, context || {}, NOW);
check("cls.list-intent", cls("sabahki goruslerim").intent, "list");
check("cls.list-filter", cls("sabahki goruslerim").dateFilter, "2026-11-30");
check("cls.list-az", cls("sabahkı görüşlərim").intent, "list");
check("cls.edit", cls("2-ci görüşü saat 5-ə keçir").intent, "edit");
check("cls.edit-index", cls("2-ci görüşü saat 5-ə keçir").targetIndex, 2);
check("cls.delete", cls("Aysellə görüşü sil").intent, "delete");
check(
  "cls.create",
  cls("Sabah saat 10-da Elvinlə görüş təyin et").intent,
  "create"
);
check("cls.other", cls("salam").intent, "other");
check(
  "cls.awaiting-ordinal",
  cls("2-ci", { awaitingTarget: "delete" }),
  {
    intent: "delete",
    dateFilter: null,
    targetIndex: 2,
    targetLast: false,
    source: "rules",
  }
);
check(
  "cls.awaiting-name",
  cls("Aysel", { awaitingTarget: "edit" }).intent,
  "edit"
);
check(
  "cls.awaiting-new-command",
  cls("Sabah saat 10-da görüş yarat", { awaitingTarget: "delete" }).intent,
  "create"
);
check("cls.bare-legv", cls("ləğv et").intent, "create");
check("cls.confirm-ctx", cls("bəli", { pendingAction: true }).intent, "confirm");
check(
  "cls.cancel-ctx",
  cls("ləğv et", { pendingAction: true }).intent,
  "cancel"
);

check("today.iso-format", /^\d{4}-\d{2}-\d{2}$/.test(bakuTodayIso()), true);
check(
  "cal.text-custom-title",
  formatMeetingsText(
    [{ title: "G", date: "2026-12-05", time: "10:00", duration: 30 }],
    { title: "Sabahkı görüşlərin (1)" }
  ).split("\n")[0],
  "Sabahkı görüşlərin (1):"
);
check(
  "cal.text-custom-empty",
  formatMeetingsText([], { emptyText: "Sabah görüşün yoxdur." }),
  "Sabah görüşün yoxdur."
);

if (failures > 0) {
  console.log(`${failures} test FAILED`);
  process.exitCode = 1;
} else {
  console.log("ALL TESTS PASSED");
}
