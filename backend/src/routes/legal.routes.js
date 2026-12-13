import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const router = Router();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const docsDir = path.resolve(__dirname, '../../../../docs/legal');

function serveDoc(name, title) {
  return (_req, res) => {
    const file = path.join(docsDir, name);
    if (!fs.existsSync(file)) return res.status(404).json({ error: { code: 'NOT_FOUND', message: `${title} not found` } });
    const md = fs.readFileSync(file, 'utf8');
    const accept = String(_req.headers.accept || '');
    if (accept.includes('text/html')) {
      const esc = md.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
      res.type('html').send(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} - Kenya Konnect</title><style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:900px;margin:40px auto;padding:0 16px;line-height:1.6;color:#0f172a;background:#f8fafc}pre{white-space:pre-wrap;word-wrap:break-word;background:#fff;border:1px solid #e2e8f0;padding:20px;border-radius:12px}</style></head><body><h1>${title}</h1><pre>${esc}</pre></body></html>`);
      return;
    }
    res.type('text/markdown').send(md);
  };
}

router.get('/privacy-policy', serveDoc('PRIVACY_POLICY.md', 'Privacy Policy'));
router.get('/terms-of-service', serveDoc('TERMS_OF_SERVICE.md', 'Terms of Service'));
router.get('/refund-policy', serveDoc('REFUND_POLICY.md', 'Refund Policy'));

export default router;
