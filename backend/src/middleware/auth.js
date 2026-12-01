import {
  isFirestoreReady,
  verifyIdToken,
} from "../services/firestoreService.js";

export function getBearerToken(req) {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");

  if (scheme !== "Bearer" || !token) return null;
  return token;
}

// Firebase ID tokeni yoxlayır, uğurludursa req.firebaseUser doldurur.
// Token yoxdursa və ya Firestore sönülüdürsə request-i bloklamır.
export async function optionalAuth(req, _res, next) {
  try {
    const token = getBearerToken(req);

    if (token) {
      req.firebaseUser = await verifyIdToken(token);
    }
  } catch {
    req.firebaseUser = null;
  }

  next();
}

export async function requireAuth(req, res, next) {
  const token = getBearerToken(req);

  if (!token) {
    return res.status(401).json({ error: "Google hesabına daxil olmamısan." });
  }

  // Firebase Admin qoşulmayıbsa token yoxlanıla bilməz: bu, istifadəçinin xətası (401)
  // deyil, server konfiqurasiyasıdır (503). Frontend bu halda birbaşa Firestore rejiminə keçir.
  if (!isFirestoreReady()) {
    return res.status(503).json({
      error: "Firestore aktiv deyil: Firebase Admin konfiqurasiyası yoxdur.",
    });
  }

  try {
    req.firebaseUser = await verifyIdToken(token);
    next();
  } catch (err) {
    return res
      .status(401)
      .json({ error: err.message || "Giriş tokeni yanlışdır." });
  }
}
