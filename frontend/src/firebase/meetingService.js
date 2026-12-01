
import {
  collection,
  addDoc,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  getDocs,
  query,
  updateDoc,
  where,
} from "firebase/firestore";

import { db, auth } from "./config";

// Yeni görüşü Firestore-da saxlamaq
export const saveMeeting = async (
  meetingDetails,
  calendarEvent,
  { demo = false } = {}
) => {
  try {
    const user = auth.currentUser;

    if (!user) {
      throw new Error("Google hesabına daxil olmamısan.");
    }

    if (!meetingDetails || !calendarEvent?.id) {
      throw new Error("Görüş məlumatları tam deyil.");
    }

    const now = new Date().toISOString();

    const meetingData = {
      userId: user.uid,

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

      createdAt: serverTimestamp(),
    };

    const docRef = await addDoc(
      collection(db, "meetings"),
      meetingData
    );

    console.log("Meeting saved:", docRef.id);

    return docRef.id;

  } catch (error) {
    console.error("Meeting save error:", error);
    throw error;
  }
};


// İstifadəçinin bütün görüşlərini Firestore-dan oxumaq
export const getMeetings = async () => {
  try {
    const user = auth.currentUser;

    if (!user) {
      throw new Error("Google hesabına daxil olmamısan.");
    }

    const meetingsQuery = query(
      collection(db, "meetings"),
      where("userId", "==", user.uid)
    );

    const querySnapshot = await getDocs(meetingsQuery);

    const meetings = querySnapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));

    // Ən yeni görüşlər əvvəl göstərilsin
    meetings.sort((a, b) => {
      const dateA = a.createdAt?.toMillis?.() || 0;
      const dateB = b.createdAt?.toMillis?.() || 0;

      return dateB - dateA;
    });

    console.log("Meetings loaded:", meetings.length);

    return meetings;

  } catch (error) {
    console.error("Meeting fetch error:", error);
    throw error;
  }
};


// Tək görüşü Firestore-dan oxumaq (yalnız öz görüşü)
export const getMeetingById = async (id) => {
  try {
    const user = auth.currentUser;

    if (!user) {
      throw new Error("Google hesabına daxil olmamısan.");
    }

    const snapshot = await getDoc(doc(db, "meetings", id));

    if (!snapshot.exists() || snapshot.data().userId !== user.uid) {
      throw new Error("Görüş tapılmadı.");
    }

    return { id: snapshot.id, ...snapshot.data() };

  } catch (error) {
    console.error("Meeting fetch by id error:", error);
    throw error;
  }
};


// Görüşü Firestore-da yeniləmək (yalnız göndərilən sahələr dəyişir)
export const updateMeeting = async (id, changes) => {
  try {
    const user = auth.currentUser;

    if (!user) {
      throw new Error("Google hesabına daxil olmamısan.");
    }

    const allowed = ["title", "date", "time", "duration", "participant", "email", "platform", "location"];
    const patch = {};

    for (const key of allowed) {
      if (key in (changes || {})) {
        patch[key] = changes[key];
      }
    }

    if (Object.keys(patch).length === 0) {
      throw new Error("Yeniləmək üçün heç bir sahə göndərilməyib.");
    }

    // Onlayn platforma ilə fiziki ünvan bir-birini istisna edir (backend-lə eyni qayda).
    if (patch.platform && patch.location) {
      throw new Error("Platforma və fiziki ünvan eyni vaxtda göndərilə bilməz.");
    }
    if (patch.platform) patch.location = null;
    else if (patch.location) patch.platform = null;

    if ("duration" in patch) {
      patch.duration = patch.duration === "" || patch.duration == null
        ? null
        : Number(patch.duration);
    }

    const ref = doc(db, "meetings", id);
    const snapshot = await getDoc(ref);

    if (!snapshot.exists() || snapshot.data().userId !== user.uid) {
      throw new Error("Görüş tapılmadı.");
    }

    await updateDoc(ref, { ...patch, updatedAt: serverTimestamp() });

    const updated = await getDoc(ref);

    return { id: updated.id, ...updated.data() };

  } catch (error) {
    console.error("Meeting update error:", error);
    throw error;
  }
};


// Görüşü Firestore-dan silmək (yalnız öz görüşü)
export const deleteMeeting = async (id) => {
  try {
    const user = auth.currentUser;

    if (!user) {
      throw new Error("Google hesabına daxil olmamısan.");
    }

    const ref = doc(db, "meetings", id);
    const snapshot = await getDoc(ref);

    if (!snapshot.exists() || snapshot.data().userId !== user.uid) {
      throw new Error("Görüş tapılmadı.");
    }

    await deleteDoc(ref);

  } catch (error) {
    console.error("Meeting delete error:", error);
    throw error;
  }
};
