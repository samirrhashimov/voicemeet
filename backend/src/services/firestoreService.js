import admin from "firebase-admin";

let db = null;
let initError = null;

function initAdmin() {
  if (db || initError) return;

  try {
    const inlineJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    const projectId = process.env.FIREBASE_PROJECT_ID;

    if (inlineJson) {
      const credential = admin.credential.cert(JSON.parse(inlineJson));
      admin.initializeApp({ credential, projectId });
    } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      admin.initializeApp({ projectId });
    } else {
      initError = new Error("Firebase Admin credential tapılmadı.");
      return;
    }

    db = admin.firestore();
  } catch (err) {
    initError = err;
  }
}

initAdmin();

export function isFirestoreReady() {
  return db !== null;
}

export function firestoreStatus() {
  if (db) return { ready: true };
  return { ready: false, reason: initError?.message || "Konfiqurasiya yoxdur." };
}

export async function verifyIdToken(idToken) {
  if (!db) {
    throw new Error("Firestore aktiv deyil: Firebase Admin konfiqurasiyası yoxdur.");
  }

  return admin.auth().verifyIdToken(idToken);
}

export async function saveMeeting(
  userId,
  meetingDetails,
  calendarEvent,
  { demo = false } = {}
) {
  if (!db) {
    throw new Error("Firestore aktiv deyil: Firebase Admin konfiqurasiyası yoxdur.");
  }

  if (!meetingDetails || !calendarEvent?.id) {
    throw new Error("Görüş məlumatları tam deyil.");
  }

  const now = new Date().toISOString();

  const meetingData = {
    userId,
    title: meetingDetails.title || "Görüş",
    date: meetingDetails.date || null,
    time: meetingDetails.time || null,
    duration: Number(meetingDetails.duration) || null,
    participant: meetingDetails.participant || null,
    email: meetingDetails.email || null,
    platform: meetingDetails.platform || null,
    location: meetingDetails.location || null,
    status: demo ? "demo" : "created",
    calendarEventId: calendarEvent.id,
    calendarLink: calendarEvent.htmlLink || null,
    meetLink: calendarEvent.hangoutLink || null,
    operations: [
      {
        action: demo ? "calendar.create.demo" : "calendar.create",
        status: "success",
        eventId: calendarEvent.id,
        at: now,
      },
      { action: "firestore.save", status: "success", at: now },
    ],
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  };

  const docRef = await db.collection("meetings").add(meetingData);

  return docRef.id;
}

export async function getMeetingsByUser(userId) {
  if (!db) {
    throw new Error("Firestore aktiv deyil: Firebase Admin konfiqurasiyası yoxdur.");
  }

  const snapshot = await db
    .collection("meetings")
    .where("userId", "==", userId)
    .get();

  const meetings = snapshot.docs.map((doc) => {
    const data = doc.data();
    return {
      id: doc.id,
      ...data,
      createdAt: data.createdAt?.toMillis?.() ?? null,
    };
  });

  meetings.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  return meetings;
}

function toMeeting(doc) {
  const data = doc.data();
  return {
    id: doc.id,
    ...data,
    createdAt: data.createdAt?.toMillis?.() ?? null,
    updatedAt: data.updatedAt?.toMillis?.() ?? null,
  };
}

// Başqasının görüşü və ya olmayan görüş üçün null qaytarır (eyni cavab).
async function getOwnedRef(userId, meetingId) {
  if (!db) {
    throw new Error("Firestore aktiv deyil: Firebase Admin konfiqurasiyası yoxdur.");
  }

  const ref = db.collection("meetings").doc(meetingId);
  const snap = await ref.get();

  if (!snap.exists || snap.data().userId !== userId) return null;

  return { ref, snap };
}

export async function getMeetingById(userId, meetingId) {
  const owned = await getOwnedRef(userId, meetingId);
  return owned ? toMeeting(owned.snap) : null;
}

export async function updateMeeting(userId, meetingId, fields) {
  const owned = await getOwnedRef(userId, meetingId);
  if (!owned) return null;

  await owned.ref.update({
    ...fields,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    operations: admin.firestore.FieldValue.arrayUnion({
      action: "meeting.update",
      status: "success",
      fields: Object.keys(fields),
      at: new Date().toISOString(),
    }),
  });

  return toMeeting(await owned.ref.get());
}

export async function deleteMeeting(userId, meetingId) {
  const owned = await getOwnedRef(userId, meetingId);
  if (!owned) return false;

  await owned.ref.delete();
  return true;
}
