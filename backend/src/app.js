import fs from "node:fs";
import cors from "cors";
import express from "express";
import swaggerUi from "swagger-ui-express";
import YAML from "yaml";
import meetingsRouter from "./routes/meetings.js";
import { errorHandler } from "./middleware/errors.js";
import {
  firestoreStatus,
  firestoreStore,
  verifyIdToken,
} from "./services/firestoreService.js";

const openApiSpec = YAML.parse(
  fs.readFileSync(new URL("./docs/openapi.yaml", import.meta.url), "utf8")
);

// store və verifyToken testlərdə əvəz oluna bilər (Firebase tələb olunmur).
export function createApp({
  store = firestoreStore,
  verifyToken = verifyIdToken,
} = {}) {
  const app = express();
  app.locals.store = store;
  app.locals.verifyToken = verifyToken;

  app.use(
    cors({ origin: process.env.FRONTEND_URL || "http://localhost:5173" })
  );
  app.use(express.json());

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", firestore: firestoreStatus() });
  });

  app.get("/api-docs.json", (_req, res) => res.json(openApiSpec));
  app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));

  app.use("/api/meetings", meetingsRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: "Tapılmadı." });
  });

  app.use(errorHandler);

  return app;
}
