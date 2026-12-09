import { Router } from 'express';

// Stub router factory: honest "not implemented" responses (no fake behavior).
export function notImplementedRouter(name, endpoints = []) {
  const r = Router();
  r.get('/__status', (_req, res) => {
    res.json({ module: name, implemented: false, endpoints });
  });
  r.use((_req, res) => {
    res.status(501).json({
      error: {
        code: 'NOT_IMPLEMENTED',
        message: `${name} module is not implemented yet. This endpoint is intentionally unavailable (no fake behavior).`,
      },
    });
  });
  return r;
}
