import { ZodError } from 'zod';

export function parseBody(schema, req) {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    const err = new Error('Validation failed');
    err.status = 400;
    err.code = 'VALIDATION_ERROR';
    err.details = result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    throw err;
  }
  return result.data;
}

export function validationErrorHandler(err, req, res, next) {
  if (err instanceof ZodError) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Validation failed', details: err.issues } });
  }
  if (err && err.code === 'VALIDATION_ERROR') {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: err.message, details: err.details } });
  }
  next(err);
}
