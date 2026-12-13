import { asyncHandler } from '../middleware/errors.js';
import { parseBody } from '../utils/validate.js';
import { connectSchema, createConnectionSession, endConnectionSession, listConnectionHistory } from '../services/connections.service.js';

export const history = asyncHandler(async (req, res) => {
  const sessions = await listConnectionHistory(req.auth.userId, Number(req.query.limit || 20));
  res.json({sessions});
});

export const connect = asyncHandler(async (req, res) => {
  const body = parseBody(connectSchema, req);
  const result = await createConnectionSession({ userId: req.auth.userId, body });
  res.status(201).json(result);
});

export const disconnect = asyncHandler(async (req, res) => {
  const sessionId = req.params.sessionId || req.body?.sessionId;
  if (!sessionId) return res.status(400).json({ error: { code: 'MISSING_SESSION_ID', message: 'sessionId is required' } });
  const result = await endConnectionSession({ userId: req.auth.userId, sessionId });
  res.json(result);
});
