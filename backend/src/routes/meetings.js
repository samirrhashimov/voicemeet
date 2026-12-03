import { Router } from "express";
import {
  buildDemoEvent,
  createCalendarEvent,
} from "../services/calendarService.js";
import {
  deleteMeeting,
  getMeetingById,
  getMeetingsByUser,
  isFirestoreReady,
  saveMeeting,
  updateMeeting,
} from "../services/firestoreService.js";
import {
  pickEditable,
  validateMeetingDetails,
} from "../services/meetingValidator.js";
import { getMissingDetails } from "../services/meetingParser.js";
import { parseMeetingSmart, updateMeetingSmart } from "../services/aiParser.js";
import { classifyIntentSmart } from "../services/intentClassifier.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";

const router = Router();

// POST /api/meetings/parse — səsli mətni görüş məlumatına çevir
router.post("/parse", async (req, res) => {
  const { text } = req.body || {};

  if (!text || !String(text).trim()) {
    return res.status(400).json({ error: "Əvvəlcə görüş məlumatını daxil et." });
  }

  const { details, source } = await parseMeetingSmart(text);

  return res.json({ details, missing: getMissingDetails(details), source });
});

// POST /api/meetings/parse/update — əskik məlumatı cavabla tamamla
router.post("/parse/update", async (req, res) => {
  const { details, answer } = req.body || {};

  if (!details || !answer || !String(answer).trim()) {
    return res
      .status(400)
      .json({ error: "Əlavə məlumatı emal etmək mümkün olmadı." });
  }

  const { details: updated, source } = await updateMeetingSmart(details, answer);

  return res.json({
    details: updated,
    missing: getMissingDetails(updated),
    source,
  });
});

// POST /api/meetings/intent — mesajın niyyətini kontekstlə təyin et.
// AI aktivdirsə o qərar verir, yoxdursa qayda əsaslı təsnifat qaytarılır.
router.post("/intent", async (req, res) => {
  const { text, context } = req.body || {};

  if (!text || !String(text).trim()) {
    return res.status(400).json({ error: "Əvvəlcə mesajı daxil et." });
  }

  const result = await classifyIntentSmart(text, context || {});

  return res.json(result);
});

// POST /api/meetings — Calendar-da görüş yarat, Firestore-da saxla.
// demo: true göndərilərsə token tələb olunmur, simulyasiya qaytarılır.
router.post("/", optionalAuth, async (req, res) => {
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

  const errors = validateMeetingDetails(details, {
    requireAll: true,
    rejectPast: true,
  });

  if (errors.length > 0) {
    return res
      .status(400)
      .json({ error: "Görüş məlumatları yanlışdır.", errors });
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

    if (req.firebaseUser && isFirestoreReady()) {
      try {
        meetingId = await saveMeeting(req.firebaseUser.uid, details, event, {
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
    } else if (!isFirestoreReady()) {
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
router.get("/", requireAuth, async (req, res) => {
  try {
    const meetings = await getMeetingsByUser(req.firebaseUser.uid);
    return res.json({ meetings });
  } catch (err) {
    return res.status(503).json({ error: err.message });
  }
});

function notFound(res) {
  return res.status(404).json({ error: "Görüş tapılmadı." });
}

// GET /api/meetings/:id — tək görüşü oxu
router.get("/:id", requireAuth, async (req, res) => {
  try {
    const meeting = await getMeetingById(req.firebaseUser.uid, req.params.id);
    return meeting ? res.json({ meeting }) : notFound(res);
  } catch (err) {
    return res.status(503).json({ error: err.message });
  }
});

// PUT /api/meetings/:id — görüşü yenilə (yalnız göndərilən sahələr dəyişir)
router.put("/:id", requireAuth, async (req, res) => {
  const changes = pickEditable(req.body);

  if (Object.keys(changes).length === 0) {
    return res
      .status(400)
      .json({ error: "Yeniləmək üçün heç bir sahə göndərilməyib." });
  }

  try {
    const current = await getMeetingById(req.firebaseUser.uid, req.params.id);
    if (!current) return notFound(res);

    // Onlayn platforma ilə fiziki ünvan bir-birini istisna edir.
    if (changes.platform && changes.location) {
      return res.status(400).json({
        error: "Görüş məlumatları yanlışdır.",
        errors: ["Platforma və fiziki ünvan eyni vaxtda göndərilə bilməz."],
      });
    }
    if (changes.platform) changes.location = null;
    else if (changes.location) changes.platform = null;

    const merged = { ...current, ...changes };
    const timeChanged = "date" in changes || "time" in changes;

    const errors = validateMeetingDetails(merged, {
      requireAll: true,
      rejectPast: timeChanged,
    });

    if (errors.length > 0) {
      return res
        .status(400)
        .json({ error: "Görüş məlumatları yanlışdır.", errors });
    }

    if ("duration" in changes) changes.duration = Number(changes.duration);

    const meeting = await updateMeeting(
      req.firebaseUser.uid,
      req.params.id,
      changes
    );

    return meeting ? res.json({ meeting }) : notFound(res);
  } catch (err) {
    return res.status(503).json({ error: err.message });
  }
});

// DELETE /api/meetings/:id — görüşü sil (yalnız Firestore qeydi)
router.delete("/:id", requireAuth, async (req, res) => {
  try {
    const deleted = await deleteMeeting(req.firebaseUser.uid, req.params.id);
    return deleted ? res.status(204).end() : notFound(res);
  } catch (err) {
    return res.status(503).json({ error: err.message });
  }
});

export default router;
