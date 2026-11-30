// CRUD və validasiya testləri. Firebase və Google tələb olunmur:
// yaddaşdakı store və saxta token yoxlayıcısı istifadə olunur.
import { createApp } from "./src/app.js";
import { validateMeetingPatch } from "./src/services/meetingValidation.js";

let failures = 0;
function check(name, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) console.log(`OK   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}\n  actual:   ${a}\n  expected: ${e}`);
  }
}

// --- validasiya (vahid testlər) ---
check("validate.ok", validateMeetingPatch({ time: "14:30", duration: 60 }), {
  value: { time: "14:30", duration: 60 },
  errors: {},
});
check("validate.bad-date", Object.keys(validateMeetingPatch({ date: "2026-02-30" }).errors), ["date"]);
check("validate.bad-time", Object.keys(validateMeetingPatch({ time: "25:00" }).errors), ["time"]);
check("validate.bad-duration", Object.keys(validateMeetingPatch({ duration: 0 }).errors), ["duration"]);
check("validate.bad-email", Object.keys(validateMeetingPatch({ email: "abc" }).errors), ["email"]);
check("validate.bad-platform", Object.keys(validateMeetingPatch({ platform: "Skype" }).errors), ["platform"]);
check("validate.null-email-ok", validateMeetingPatch({ email: null }).value, { email: null });
check("validate.unknown-ignored", validateMeetingPatch({ userId: "hack", status: "x" }).value, {});
check("validate.non-object", Object.keys(validateMeetingPatch("x").errors), ["body"]);

// --- yaddaşdakı store ---
const db = new Map();
let seq = 0;
const store = {
  isReady: () => true,
  save: async (uid, d, ev, { demo }) => {
    const id = `m${++seq}`;
    db.set(id, { id, userId: uid, ...d, status: demo ? "demo" : "created", calendarEventId: ev.id, operations: [] });
    return id;
  },
  listByUser: async (uid) => [...db.values()].filter((m) => m.userId === uid),
  getById: async (id) => db.get(id) || null,
  update: async (id, patch, op) => {
    const next = { ...db.get(id), ...patch, operations: [...db.get(id).operations, op] };
    db.set(id, next);
    return next;
  },
  remove: async (id) => void db.delete(id),
};
const verifyToken = async (t) => {
  if (t === "tok-a") return { uid: "a" };
  if (t === "tok-b") return { uid: "b" };
  throw new Error("Giriş tokeni yanlışdır.");
};

const server = createApp({ store, verifyToken }).listen(0);
const base = `http://127.0.0.1:${server.address().port}`;
const realFetch = globalThis.fetch;

// Google çağırışlarını saxtalaşdır, lokal serverə real sorğu get.
const googleCalls = [];
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (!u.startsWith("https://")) return realFetch(url, opts);
  googleCalls.push(`${opts.method || "GET"} ${u.split("?")[0].split("/v3/")[1] || "tokeninfo"}`);
  if (u.includes("tokeninfo")) {
    return new Response(JSON.stringify({ scope: "https://www.googleapis.com/auth/calendar.events" }), { status: 200 });
  }
  if (opts.method === "DELETE") return new Response(null, { status: 204 });
  return new Response(JSON.stringify({ id: "ev1" }), { status: 200 });
};

async function call(method, path, { token = "tok-a", body, headers = {} } = {}) {
  const res = await realFetch(base + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

// Hazır görüşlər
db.set("real1", { id: "real1", userId: "a", title: "Real", date: "2030-01-10", time: "10:00", duration: 30, status: "created", calendarEventId: "ev1", operations: [] });
db.set("demo1", { id: "demo1", userId: "a", title: "Demo", date: "2030-01-11", time: "11:00", duration: 30, status: "demo", calendarEventId: "demo-x", operations: [] });
db.set("other1", { id: "other1", userId: "b", title: "Başqası", date: "2030-01-12", time: "12:00", duration: 30, status: "created", calendarEventId: "ev9", operations: [] });

// Auth
check("auth.no-token", (await call("GET", "/api/meetings/real1", { token: null })).status, 401);
check("auth.bad-token", (await call("GET", "/api/meetings/real1", { token: "zzz" })).status, 401);

// READ
let r = await call("GET", "/api/meetings");
check("list.own-only", r.json.meetings.map((m) => m.id).sort(), ["demo1", "real1"]);
r = await call("GET", "/api/meetings/real1");
check("get.ok", [r.status, r.json.meeting.title], [200, "Real"]);
check("get.missing-404", (await call("GET", "/api/meetings/nope")).status, 404);
check("get.other-user-404", (await call("GET", "/api/meetings/other1")).status, 404);

// UPDATE
r = await call("PATCH", "/api/meetings/real1", { body: { duration: 0, email: "x" } });
check("patch.invalid-400", [r.status, Object.keys(r.json.fields)], [400, ["duration", "email"]]);
r = await call("PATCH", "/api/meetings/real1", { body: {} });
check("patch.empty-400", r.status, 400);
r = await call("PATCH", "/api/meetings/real1", { body: { date: "2020-01-01" } });
check("patch.past-400", r.status, 400);
r = await call("PATCH", "/api/meetings/other1", { body: { title: "Hack" } });
check("patch.other-user-404", r.status, 404);
r = await call("PATCH", "/api/meetings/demo1", { body: { title: "Yeni demo", userId: "b" } });
check("patch.demo-ok", [r.status, r.json.meeting.title, r.json.meeting.userId, r.json.warning], [200, "Yeni demo", "a", null]);
r = await call("PATCH", "/api/meetings/real1", { body: { time: "15:30" } });
check("patch.no-calendar-token-warning", [r.status, r.json.calendarSynced, Boolean(r.json.warning), r.json.meeting.time], [200, false, true, "15:30"]);
r = await call("PATCH", "/api/meetings/real1", { body: { time: "16:00" }, headers: { "X-Calendar-Token": "g-tok" } });
check("patch.calendar-sync", [r.status, r.json.calendarSynced, r.json.meeting.time], [200, true, "16:00"]);
check("patch.calendar-calls", googleCalls.filter((c) => c.startsWith("PATCH")), ["PATCH calendars/primary/events/ev1"]);

// DELETE
check("delete.other-user-404", (await call("DELETE", "/api/meetings/other1")).status, 404);
r = await call("DELETE", "/api/meetings/demo1");
check("delete.demo-ok", [r.status, r.json.deleted], [200, true]);
check("delete.gone", (await call("GET", "/api/meetings/demo1")).status, 404);
r = await call("DELETE", "/api/meetings/real1", { headers: { "X-Calendar-Token": "g-tok" } });
check("delete.calendar-sync", [r.status, r.json.calendarSynced], [200, true]);
check("delete.calendar-call", googleCalls.filter((c) => c.startsWith("DELETE")), ["DELETE calendars/primary/events/ev1"]);
check("delete.twice-404", (await call("DELETE", "/api/meetings/real1")).status, 404);

// Xəta idarəetməsi
const bad = await realFetch(`${base}/api/meetings/parse`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{oops" });
check("error.bad-json-400", bad.status, 400);
check("error.unknown-route-404", (await call("GET", "/nope", { token: null })).status, 404);

server.close();
globalThis.fetch = realFetch;

if (failures > 0) {
  console.log(`${failures} CRUD test FAILED`);
  process.exitCode = 1;
} else {
  console.log("ALL CRUD TESTS PASSED");
}
