import { createApp } from '../src/router.js';

let appPromise = null;

function getApp() {
  if (!appPromise) {
    appPromise = createApp().catch((err) => {
      appPromise = null;
      throw err;
    });
  }
  return appPromise;
}

function normalizeVercelUrl(req) {
  try {
    const rawUrl = req.url || '/';
    const parsed = new URL(rawUrl, 'http://localhost');
    if (parsed.pathname === '/api/index' && parsed.searchParams.has('path')) {
      const targetPath = parsed.searchParams.get('path') || '';
      parsed.searchParams.delete('path');
      const qs = parsed.searchParams.toString();
      req.url = `/api/${targetPath.replace(/^\/+/, '')}${qs ? `?${qs}` : ''}`;
    }
  } catch {
    // Keep original req.url if parsing fails
  }
}

export default async function handler(req, res) {
  try {
    normalizeVercelUrl(req);
    const app = await getApp();
    await app.handleRequest(req, res);
  } catch (err) {
    appPromise = null;
    console.error('[AssignmentWala Vercel function error]', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          error: 'Server function failed to run.',
          detail: err && err.message ? err.message : 'Unknown error',
        })
      );
    }
  }
}
