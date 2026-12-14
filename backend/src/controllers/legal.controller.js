import { asyncHandler } from '../middleware/errors.js';
import { parseBody } from '../utils/validate.js';
import { acceptanceSchema, recordAcceptance, listAcceptances } from '../services/legalAcceptance.service.js';

export const accept = asyncHandler(async (req, res) => {
  const body = parseBody(acceptanceSchema, req);
  const row = await recordAcceptance({ userId: req.auth.userId, body, source: 'mobile_app' });
  res.status(201).json({ acceptance: row });
});

export const mine = asyncHandler(async (req, res) => {
  const rows = await listAcceptances(req.auth.userId);
  res.json({ acceptances: rows });
});
