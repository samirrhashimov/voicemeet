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
      req.firebaseUser = await req.app.locals.verifyToken(token);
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

  try {
    req.firebaseUser = await req.app.locals.verifyToken(token);
    next();
  } catch (err) {
    return res
      .status(401)
      .json({ error: err.message || "Giriş tokeni yanlışdır." });
  }
}
