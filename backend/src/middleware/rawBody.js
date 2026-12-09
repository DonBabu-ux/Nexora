// Capture raw body for webhook signature verification.
// Must be mounted BEFORE express.json() for the webhook route, or used as a route-level parser.
export function rawJson(options = {}) {
  const limit = options.limit || '256kb';
  return (req, res, next) => {
    let data = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => { data += chunk; if (data.length > 1024 * 1024) { req.destroy(); } });
    req.on('end', () => {
      req.rawBody = data;
      try {
        req.body = data ? JSON.parse(data) : {};
        next();
      } catch (e) {
        res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Invalid JSON body' } });
      }
    });
    req.on('error', next);
  };
}
