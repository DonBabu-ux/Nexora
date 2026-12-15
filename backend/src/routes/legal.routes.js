import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { requireAuth } from '../middleware/auth.js';
import { accept, mine } from '../controllers/legal.controller.js';

const router = Router();

const DOCS = {
  'terms-of-service': {file: 'TERMS_AND_CONDITIONS.md', title: 'Terms and Conditions'},
  'privacy-policy': {file: 'PRIVACY_POLICY.md', title: 'Privacy Policy'},
  'acceptable-use': {file: 'ACCEPTABLE_USE_GUIDELINES.md', title: 'Acceptable Use Guidelines'},
  'security-notice': {file: 'VPN_SECURITY_NOTICE.md', title: 'VPN Security & Transparency Notice'},
};

function resolveDoc(file) {
  // Support local dev (cwd=backend/), repo-root, and Vercel/serverless bundles.
  const here = path.dirname(new URL(import.meta.url).pathname);
  const candidates = [
    path.resolve(process.cwd(), 'docs/legal', file),
    path.resolve(process.cwd(), '../docs/legal', file),
    path.resolve(process.cwd(), 'backend/docs/legal', file),
    path.resolve(here, '../../../docs/legal', file),
    path.resolve(here, '../../../../docs/legal', file),
    path.resolve(here, '../../docs/legal', file),
  ];
  for (const p of candidates) { if (fs.existsSync(p)) return p; }
  return null;
}

router.get('/documents', (_req, res) => {
  res.json({
    documents: Object.entries(DOCS).map(([slug, v]) => ({
      slug, title: v.title, version: 'v1.0', effectiveDate: '[EFFECTIVE_DATE]', draft: true,
      url: `/api/v1/legal/${slug}`,
    })),
  });
});

router.get('/:slug', (req, res) => {
  const meta = DOCS[req.params.slug];
  if (!meta) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Document not found' } });
  const p = resolveDoc(meta.file);
  if (!p) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Document not available' } });
  const md = fs.readFileSync(p, 'utf8');
  res.json({ slug: req.params.slug, title: meta.title, version: 'v1.0', effectiveDate: '[EFFECTIVE_DATE]', lastUpdated: '[LAST_UPDATED_DATE]', draft: true, format: 'markdown', content: md });
});

router.post('/acceptances', requireAuth, accept);
router.get('/acceptances/me', requireAuth, mine);

export default router;
