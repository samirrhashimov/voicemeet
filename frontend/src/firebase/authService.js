import {
  signInWithPopup,
  signOut,
  GoogleAuthProvider,
  setPersistence,
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
} from "firebase/auth";

import { auth } from "./config";

const provider = new GoogleAuthProvider();

// Girişlə birlikdə təqvim də avtomatik qoşulur — tək popup kifayətdir.
provider.addScope("https://www.googleapis.com/auth/calendar.events");

const ensurePersistence = () =>
  setPersistence(auth, browserLocalPersistence);

export const loginWithGoogle = async () => {
  await ensurePersistence();

  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);

  return {
    user: result.user,
    // İstifadəçi təqvim icazəsini verməsə null olur — onda ayarlardan qoşulur.
    calendarAccessToken: credential?.accessToken ?? null,
  };
};

export const registerWithEmail = async (name, email, password) => {
  await ensurePersistence();

  const result = await createUserWithEmailAndPassword(
    auth,
    email.trim(),
    password
  );

  if (name?.trim()) {
    await updateProfile(result.user, { displayName: name.trim() });
  }

  return { user: result.user };
};

export const loginWithEmail = async (email, password) => {
  await ensurePersistence();

  const result = await signInWithEmailAndPassword(
    auth,
    email.trim(),
    password
  );

  return { user: result.user };
};

export const logoutFromFirebase = async () => {
  await signOut(auth);
};

// Firebase xəta kodlarını Azərbaycan dilində izahlı mesaja çevirir.
export const translateAuthError = (err) => {
  switch (err?.code) {
    case "auth/email-already-in-use":
      return "Bu e-poçt artıq qeydiyyatdan keçib. Daxil olmağa çalışın.";
    case "auth/invalid-email":
      return "E-poçt ünvanı düzgün formatda deyil.";
    case "auth/weak-password":
      return "Şifrə ən azı 6 simvol olmalıdır.";
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "E-poçt və ya şifrə yanlışdır.";
    case "auth/too-many-requests":
      return "Çox sayda cəhd oldu. Bir az sonra yenidən yoxlayın.";
    case "auth/popup-closed-by-user":
      return "Google pəncərəsi bağlandı. Yenidən cəhd edin.";
    case "auth/operation-not-allowed":
      return "Bu giriş üsulu aktiv deyil. Firebase Console-da aktivləşdirin.";
    case "auth/network-request-failed":
      return "Şəbəkə xətası. İnternet bağlantınızı yoxlayın.";
    default:
      return err?.message || "Xəta baş verdi. Yenidən cəhd edin.";
  }
};