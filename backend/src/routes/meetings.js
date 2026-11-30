import { Router } from "express";
import {
  buildDemoEvent,
  createCalendarEvent,
  deleteCalendarEvent,
  updateCalendarEvent,
} from "../services/calendarService.js";
import { validateMeetingPatch } from "../services/meetingValidation.js";
import { HttpError, asyncHandler } from "../middleware/errors.js";
import {
  getMissingDetails,
  parseMeetingRequest,
  updateMeetingDetails,
} from "../services/meetingParser.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";

const router = Router();

// POST /api/meetings/parse — səsli mətni görüş məlumatına çevir
router.post("/parse", (req, res) => {
  const { text } = req.body || {};

  if (!text || !String(text).trim()) {
    return res.status(400).json({ error: "Əvvəlcə görüş məlumatını daxil et." });
  }

  const details = parseMeetingRequest(text);

  return res.json({ details, missing: getMissingDetails(details) });
});

// POST /api/meetings/parse/update — əskik məlumatı cavabla tamamla
router.post("/parse/update", (req, res) => {
  const { details, answer } = req.body || {};

  if (!details || !answer || !String(answer).trim()) {
    return res
      .status(400)
      .json({ error: "Əlavə məlumatı emal etmək mümkün olmadı." });
  }

  const updated = updateMeetingDetails(details, answer);

  return res.json({ details: updated, missing: getMissingDetails(updated) });
});

// POST /api/meetings — Calendar-da görüş yarat, Firestore-da saxla.
// demo: true göndərilərsə token tələb olunmur, simulyasiya qaytarılır.
router.post("/", optionalAuth, async (req, res) => {
  const store = req.app.locals.store;
  const { details, calendarAccessToken, demo } = req.body || {};

  if (!details) {
    return res.status(400).json({ error: "Görüş məlumatları tapılmadı." });
  }

  const missing = getMissingDetails(details);

  if (missing.length > 0) {
    return res
      .status(400)
      .json({ error: "Görüşün bütün məlumatlarını tamamla.", missing });
  }

  if (!demo && !calendarAccessToken) {
    return res
      .status(401)
      .json({ error: "Əvvəlcə Google hesabını qoşmalısan." });
  }

  try {
    const event = demo
      ? buildDemoEvent(details)
      : await createCalendarEvent(calendarAccessToken, details);

    let meetingId = null;
    let stored = false;
    let storeWarning = null;

    if (req.firebaseUser && store.isReady()) {
      try {
        meetingId = await store.save(req.firebaseUser.uid, details, event, {
          demo: Boolean(demo),
        });
        stored = true;
      } catch (err) {
        storeWarning = err.message;
      }
    } else if (!req.firebaseUser) {
      storeWarning = demo
        ? "Demo görüş Firestore-da saxlanılmadı: giriş edilməyib."
        : "Görüş Google Calendar-da yaradıldı, lakin giriş olmadığı üçün Firestore-da saxlanılmadı.";
    } else if (!store.isReady()) {
      storeWarning = demo
        ? "Demo görüş Firestore-da saxlanılmadı: backend-də Firestore konfiqurasiyası yoxdur."
        : "Görüş Google Calendar-da yaradıldı, lakin backend-də Firestore konfiqurasiyası yoxdur.";
    }

    return res.status(201).json({ event, meetingId, stored, storeWarning });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

// GET /api/meetings — istifadəçinin görüşlərini oxu
router.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    try {
      const meetings = await req.app.locals.store.listByUser(req.firebaseUser.uid);
      return res.json({ meetings });
    } catch (err) {
      throw new HttpError(503, err.message);
    }
  })
);

// Görüşü tapır; başqasının görüşü üçün də 404 qaytarır (məlumat sızmasın).
async function loadOwnedMeeting(req) {
  let meeting;

  try {
    meeting = await req.app.locals.store.getById(req.params.id);
  } catch (err) {
    throw new HttpError(503, err.message);
  }

  if (!meeting || meeting.userId !== req.firebaseUser.uid) {
    throw new HttpError(404, "Görüş tapılmadı.");
  }

  return meeting;
}

// Calendar sinxronizasiyası yalnız real görüş və X-Calendar-Token header-i varsa edilir.
function calendarToken(req, meeting) {
  if (meeting.status === "demo" || !meeting.calendarEventId) return null;
  return req.get("x-calendar-token") || null;
}

// GET /api/meetings/:id
router.get(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    return res.json({ meeting: await loadOwnedMeeting(req) });
  })
);

// PATCH /api/meetings/:id — görüşü yenilə
router.patch(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { value, errors } = validateMeetingPatch(req.body);

    if (Object.keys(errors).length > 0) {
      throw new HttpError(400, "Göndərilən məlumatlar düzgün deyil.", { fields: errors });
    }

    if (Object.keys(value).length === 0) {
      throw new HttpError(400, "Yeniləmək üçün heç bir sahə göndərilməyib.");
    }

    const meeting = await loadOwnedMeeting(req);
    const merged = { ...meeting, ...value };

    if ("date" in value || "time" in value) {
      const start = new Date(`${merged.date}T${merged.time}:00+04:00`);
      if (Number.isNaN(start.getTime()) || start <= new Date()) {
        throw new HttpError(400, "Görüş tarixi və saatı keçmişdə ola bilməz.", {
          fields: { date: "Tarix və saat gələcəkdə olmalıdır." },
        });
      }
    }

    let calendarSynced = false;
    let warning = null;
    const token = calendarToken(req, meeting);

    if (token) {
      try {
        await updateCalendarEvent(token, meeting.calendarEventId, merged);
        calendarSynced = true;
      } catch (err) {
        throw new HttpError(502, `Google Calendar yenilənmədi: ${err.message}`);
      }
    } else if (meeting.status !== "demo") {
      warning = "Görüş yalnız bazada yeniləndi: Google Calendar tokeni göndərilməyib.";
    }

    const updated = await req.app.locals.store.update(req.params.id, value, {
      action: calendarSynced ? "calendar.update" : "firestore.update",
      status: "success",
    });

    return res.json({ meeting: updated, calendarSynced, warning });
  })
);

// DELETE /api/meetings/:id — görüşü sil
router.delete(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const meeting = await loadOwnedMeeting(req);

    let calendarSynced = false;
    let warning = null;
    const token = calendarToken(req, meeting);

    if (token) {
      try {
        await deleteCalendarEvent(token, meeting.calendarEventId);
        calendarSynced = true;
      } catch (err) {
        throw new HttpError(502, `Google Calendar-dan silinmədi: ${err.message}`);
      }
    } else if (meeting.status !== "demo") {
      warning = "Görüş yalnız bazadan silindi: Google Calendar tokeni göndərilməyib.";
    }

    await req.app.locals.store.remove(req.params.id);

    return res.json({ deleted: true, id: req.params.id, calendarSynced, warning });
  })
);

export default router;
