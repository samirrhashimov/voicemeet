import fs from "node:fs";
import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import swaggerUi from "swagger-ui-express";
import YAML from "yaml";
import meetingsRouter from "./routes/meetings.js";
import { firestoreStatus } from "./services/firestoreService.js";

const openApiSpec = YAML.parse(
  fs.readFileSync(new URL("./docs/openapi.yaml", import.meta.url), "utf8")
);

export function createApp() {
  const app = express();

  // Render/Railway kimi proxy arxasında real istifadəçi IP-si üçün.
  app.set("trust proxy", 1);

  // Təhlükəsizlik başlıqları. Swagger UI inline skript işlətdiyi üçün
  // CSP yalnız /api-docs üçün söndürülür.
  const secure = helmet();
  const secureDocs = helmet({ contentSecurityPolicy: false });
  app.use((req, res, next) =>
    (req.path.startsWith("/api-docs") ? secureDocs : secure)(req, res, next)
  );

  app.use(
    cors({ origin: process.env.FRONTEND_URL || "http://localhost:5173" })
  );
  app.use(express.json({ limit: "100kb" }));

  // Sorğu limiti: ümumi API və (AI xərci olan) parse endpoint-ləri üçün ayrıca.
  const tooMany = { error: "Çox sorğu göndərildi. Bir az sonra yenidən cəhd edin." };
  const apiLimiter = rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: tooMany,
  });
  const parseLimiter = rateLimit({
    windowMs: 60_000,
    limit: 20,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: tooMany,
  });
  app.use("/api", apiLimiter);
  app.use("/api/meetings/parse", parseLimiter);
  app.use("/api/meetings/intent", parseLimiter);

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", firestore: firestoreStatus() });
  });

  app.get("/api-docs.json", (_req, res) => res.json(openApiSpec));
  app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));

  app.use("/api/meetings", meetingsRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: "Tapılmadı." });
  });

  // Yanlış JSON və gözlənilməz xətalar HTML yox, JSON qaytarsın.
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err?.type === "entity.parse.failed") {
      return res.status(400).json({ error: "Sorğunun JSON formatı yanlışdır." });
    }
    if (err?.type === "entity.too.large") {
      return res.status(413).json({ error: "Sorğu çox böyükdür." });
    }
    console.error(err);
    return res.status(500).json({ error: "Daxili server xətası." });
  });

  return app;
}
