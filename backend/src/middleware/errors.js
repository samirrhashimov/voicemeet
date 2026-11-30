export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

// Async marşrut xətalarını mərkəzi error handler-ə ötürür.
export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Sorğunun gövdəsi yanlış JSON-dur." });
  }

  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, ...err.extra });
  }

  console.error(err);
  return res
    .status(500)
    .json({ error: "Daxili server xətası. Bir az sonra yenidən yoxla." });
}
