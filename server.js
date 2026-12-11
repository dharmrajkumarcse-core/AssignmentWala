import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

import { loadDotEnv, getConfig } from './src/env.js';
import {
  hashPassword,
  verifyPassword,
  signSessionToken,
  verifySessionToken,
  parseCookies,
  buildSessionCookie,
  buildClearSessionCookie,
  signGuestChatToken,
  verifyGuestChatToken,
  buildGuestChatCookie,
  sanitizePublicUser,
  SESSION_COOKIE_NAME,
  CHAT_GUEST_COOKIE_NAME,
} from './src/auth.js';
import {
  validateSignup,
  validateLogin,
  validateAssignmentRequest,
  validateAdminUpdate,
  validateUploadedFile,
  validateChatMessage,
  validatePracticeAttempt,
  REQUEST_STATUSES,
} from './src/validation.js';
import { parseJsonBody, parseMultipartForm } from './src/multipart.js';
import { createStore } from './src/store.js';
import { createRateLimiter, createCooldownTracker } from './src/rateLimit.js';
import { PRACTICE_PROBLEMS } from './src/practiceProblems.js';

const CHAT_COOLDOWN_MS = 30_000;
const PRACTICE_PROBLEM_IDS = new Set(PRACTICE_PROBLEMS.map((p) => p.id));

const PUBLIC_FILES = new Map([
  ['/', { file: 'index.html', contentType: 'text/html; charset=utf-8' }],
  ['/index.html', { file: 'index.html', contentType: 'text/html; charset=utf-8' }],
  ['/auth.html', { file: 'auth.html', contentType: 'text/html; charset=utf-8' }],
  ['/dashboard.html', { file: 'dashboard.html', contentType: 'text/html; charset=utf-8' }],
  ['/admin.html', { file: 'admin.html', contentType: 'text/html; charset=utf-8' }],
  ['/chat.html', { file: 'chat.html', contentType: 'text/html; charset=utf-8' }],
  ['/practice.html', { file: 'practice.html', contentType: 'text/html; charset=utf-8' }],
  ['/style.css', { file: 'style.css', contentType: 'text/css; charset=utf-8' }],
  ['/script.js', { file: 'script.js', contentType: 'application/javascript; charset=utf-8' }],
  ['/portal.js', { file: 'portal.js', contentType: 'application/javascript; charset=utf-8' }],
  ['/admin.js', { file: 'admin.js', contentType: 'application/javascript; charset=utf-8' }],
  ['/chat.js', { file: 'chat.js', contentType: 'application/javascript; charset=utf-8' }],
  ['/practice.js', { file: 'practice.js', contentType: 'application/javascript; charset=utf-8' }],
  [
    '/practice-worker.js',
    {
      file: 'practice-worker.js',
      contentType: 'application/javascript; charset=utf-8',
      // Isolated sandbox worker: allows new Function() strictly inside Worker with zero network/DOM
      cspOverride: "default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src 'none'",
    },
  ],
]);

const BASE_SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
};

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...BASE_SECURITY_HEADERS,
    ...extraHeaders,
  });
  res.end(body);
}

function getClientIp(req) {
  return req.socket?.remoteAddress || 'unknown';
}

function isSameOriginRequest(req) {
  const host = req.headers.host;
  if (!host) return true;

  const origin = req.headers.origin;
  if (origin) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }

  const referer = req.headers.referer;
  if (referer) {
    try {
      return new URL(referer).host === host;
    } catch {
      return false;
    }
  }

  // Allow non-browser / direct API clients (curl, test suite) that send no Origin/Referer
  return true;
}

function serializeRequestForClient(reqItem) {
  return {
    id: reqItem.id,
    studentId: reqItem.studentId,
    studentName: reqItem.studentName,
    studentEmail: reqItem.studentEmail,
    title: reqItem.title,
    subject: reqItem.subject,
    educationLevel: reqItem.educationLevel,
    instructions: reqItem.instructions,
    deadline: reqItem.deadline,
    status: reqItem.status,
    studyOutline: reqItem.studyOutline,
    mentorNotes: reqItem.mentorNotes || '',
    reviewedBy: reqItem.reviewedBy || null,
    attachment: reqItem.attachment
      ? {
          originalName: reqItem.attachment.originalName,
          mimeType: reqItem.attachment.mimeType,
          size: reqItem.attachment.size,
          downloadUrl: `/api/requests/${encodeURIComponent(reqItem.id)}/file`,
        }
      : null,
    createdAt: reqItem.createdAt,
    updatedAt: reqItem.updatedAt,
  };
}

function serializeChatForClient(msg) {
  return {
    id: msg.id,
    authorName: msg.authorName,
    authorRole: msg.authorRole,
    topic: msg.topic,
    message: msg.message,
    createdAt: msg.createdAt,
  };
}

export async function createServer(overrides = {}) {
  loadDotEnv();
  const baseConfig = getConfig(overrides.rootDir || process.cwd());
  const config = {
    chatCooldownMs: CHAT_COOLDOWN_MS,
    authRateLimitMax: 20,
    ...baseConfig,
    ...overrides,
  };

  fs.mkdirSync(config.dataDir, { recursive: true });
  fs.mkdirSync(config.uploadDir, { recursive: true });

  const store = createStore(config.dataDir);
  const authLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: config.authRateLimitMax,
  });
  const apiLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 120,
  });
  const chatCooldown = createCooldownTracker(config.chatCooldownMs);

  if (config.adminEmail && config.adminPassword) {
    await store.ensureSeedAdmin({
      name: config.adminName,
      email: config.adminEmail,
      passwordHash: hashPassword(config.adminPassword),
    });
  }

  async function getAuthenticatedUser(req) {
    const cookies = parseCookies(req.headers.cookie || '');
    const token = cookies[SESSION_COOKIE_NAME];
    const claims = verifySessionToken(token, config.sessionSecret);
    if (!claims) return null;
    const user = await store.findUserById(claims.sub);
    return user || null;
  }

  function resolveChatSender(req, user) {
    const clientIp = getClientIp(req);
    if (user) {
      return {
        keys: [`user:${user.id}`],
        guestTokenToSet: null,
        authorId: user.id,
        authorRole: user.role === 'admin' ? 'admin' : 'student',
      };
    }

    const cookies = parseCookies(req.headers.cookie || '');
    let guestId = verifyGuestChatToken(cookies[CHAT_GUEST_COOKIE_NAME], config.sessionSecret);
    let guestTokenToSet = null;
    if (!guestId) {
      guestId = crypto.randomUUID();
      guestTokenToSet = signGuestChatToken(guestId, config.sessionSecret);
    }

    return {
      keys: [`guest:${guestId}`, `ip:${clientIp}`],
      guestTokenToSet,
      authorId: `guest:${guestId}`,
      authorRole: 'guest',
    };
  }

  const server = http.createServer(async (req, res) => {
    try {
      const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = parsedUrl.pathname;
      const method = (req.method || 'GET').toUpperCase();
      const clientIp = getClientIp(req);

      // Static public allowlist
      if (method === 'GET' && PUBLIC_FILES.has(pathname)) {
        const entry = PUBLIC_FILES.get(pathname);
        const targetPath = path.join(config.rootDir, entry.file);
        if (!fs.existsSync(targetPath)) {
          sendJson(res, 404, { error: 'Page not found.' });
          return;
        }
        const content = fs.readFileSync(targetPath);
        const headers = {
          'Content-Type': entry.contentType,
          ...BASE_SECURITY_HEADERS,
        };
        if (entry.cspOverride) {
          headers['Content-Security-Policy'] = entry.cspOverride;
        }
        res.writeHead(200, headers);
        res.end(content);
        return;
      }

      if (pathname.startsWith('/api/')) {
        const apiRate = apiLimiter.consume(`api:${clientIp}`);
        if (!apiRate.allowed) {
          sendJson(
            res,
            429,
            { error: 'Too many requests. Please slow down.', retryAfterSeconds: apiRate.retryAfterSeconds },
            { 'Retry-After': String(apiRate.retryAfterSeconds) }
          );
          return;
        }

        if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(method) && !isSameOriginRequest(req)) {
          sendJson(res, 403, { error: 'Cross-origin state-changing requests are blocked.' });
          return;
        }
      }

      if (method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, {
          status: 'ok',
          maxUploadMb: config.maxUploadMb,
          chatCooldownSeconds: Math.ceil(config.chatCooldownMs / 1000),
          adminConfigured: Boolean(config.adminEmail && config.adminPassword),
        });
        return;
      }

      // Auth: Student Sign Up (role is always forced to 'student')
      if (method === 'POST' && pathname === '/api/auth/signup') {
        const authRate = authLimiter.consume(`auth:${clientIp}`);
        if (!authRate.allowed) {
          sendJson(
            res,
            429,
            {
              error: `Too many authentication attempts. Try again in ${authRate.retryAfterSeconds} seconds.`,
              retryAfterSeconds: authRate.retryAfterSeconds,
            },
            { 'Retry-After': String(authRate.retryAfterSeconds) }
          );
          return;
        }

        const body = await parseJsonBody(req, 64 * 1024);
        const validation = validateSignup(body);
        if (!validation.ok) {
          sendJson(res, 400, { error: validation.error });
          return;
        }

        const user = await store.createUser({
          name: validation.value.name,
          email: validation.value.email,
          passwordHash: hashPassword(validation.value.password),
          role: 'student',
          educationLevel: validation.value.educationLevel,
        });

        const token = signSessionToken(user, config.sessionSecret);
        sendJson(
          res,
          201,
          { user: sanitizePublicUser(user) },
          { 'Set-Cookie': buildSessionCookie(token, { isProduction: config.isProduction }) }
        );
        return;
      }

      // Auth: Login (student or admin)
      if (method === 'POST' && pathname === '/api/auth/login') {
        const authRate = authLimiter.consume(`auth:${clientIp}`);
        if (!authRate.allowed) {
          sendJson(
            res,
            429,
            {
              error: `Too many login attempts. Try again in ${authRate.retryAfterSeconds} seconds.`,
              retryAfterSeconds: authRate.retryAfterSeconds,
            },
            { 'Retry-After': String(authRate.retryAfterSeconds) }
          );
          return;
        }

        const body = await parseJsonBody(req, 64 * 1024);
        const validation = validateLogin(body);
        if (!validation.ok) {
          sendJson(res, 400, { error: validation.error });
          return;
        }

        const user = await store.findUserByEmail(validation.value.email);
        if (!user || !verifyPassword(validation.value.password, user.passwordHash)) {
          sendJson(res, 401, { error: 'Invalid email or password.' });
          return;
        }

        const token = signSessionToken(user, config.sessionSecret);
        sendJson(
          res,
          200,
          { user: sanitizePublicUser(user) },
          { 'Set-Cookie': buildSessionCookie(token, { isProduction: config.isProduction }) }
        );
        return;
      }

      if (method === 'POST' && pathname === '/api/auth/logout') {
        sendJson(
          res,
          200,
          { ok: true },
          { 'Set-Cookie': buildClearSessionCookie({ isProduction: config.isProduction }) }
        );
        return;
      }

      if (method === 'GET' && pathname === '/api/auth/me') {
        const user = await getAuthenticatedUser(req);
        if (!user) {
          sendJson(res, 401, { error: 'Not authenticated.' });
          return;
        }
        sendJson(res, 200, { user: sanitizePublicUser(user) });
        return;
      }

      // Coding Lab (CodeTantra / HackerRank style): list problems (open to all)
      if (method === 'GET' && pathname === '/api/practice/problems') {
        sendJson(res, 200, { problems: PRACTICE_PROBLEMS });
        return;
      }

      // Coding Lab: list student's saved attempts
      if (method === 'GET' && pathname === '/api/practice/attempts') {
        const user = await getAuthenticatedUser(req);
        if (!user) {
          sendJson(res, 401, { error: 'Please sign in to view your saved coding attempts.' });
          return;
        }
        const attempts = await store.listPracticeAttemptsByStudent(user.id);
        sendJson(res, 200, { attempts });
        return;
      }

      // Coding Lab: save student's practice attempt
      if (method === 'POST' && pathname === '/api/practice/attempts') {
        const user = await getAuthenticatedUser(req);
        if (!user) {
          sendJson(res, 401, { error: 'Please sign in to save your coding lab progress.' });
          return;
        }
        const body = await parseJsonBody(req, 64 * 1024);
        const validation = validatePracticeAttempt(body, PRACTICE_PROBLEM_IDS);
        if (!validation.ok) {
          sendJson(res, 400, { error: validation.error });
          return;
        }
        const saved = await store.savePracticeAttempt({
          studentId: user.id,
          ...validation.value,
        });
        sendJson(res, 201, { attempt: saved });
        return;
      }

      // Open Study Chat: Read messages (open for all)
      if (method === 'GET' && pathname === '/api/chat') {
        const user = await getAuthenticatedUser(req);
        const sender = resolveChatSender(req, user);
        const cooldownCheck = chatCooldown.check(sender.keys);
        const messages = await store.listChatMessages(60);

        const headers = {};
        if (sender.guestTokenToSet) {
          headers['Set-Cookie'] = buildGuestChatCookie(sender.guestTokenToSet, {
            isProduction: config.isProduction,
          });
        }

        sendJson(
          res,
          200,
          {
            messages: messages.map(serializeChatForClient),
            cooldownSeconds: Math.ceil(config.chatCooldownMs / 1000),
            retryAfterSeconds: cooldownCheck.allowed ? 0 : cooldownCheck.retryAfterSeconds,
            viewer: user ? sanitizePublicUser(user) : null,
          },
          headers
        );
        return;
      }

      // Open Study Chat: Send message with server-enforced 30s cooldown per send
      if (method === 'POST' && pathname === '/api/chat') {
        const user = await getAuthenticatedUser(req);
        const sender = resolveChatSender(req, user);
        const cooldownCheck = chatCooldown.check(sender.keys);
        const headers = {};

        if (sender.guestTokenToSet) {
          headers['Set-Cookie'] = buildGuestChatCookie(sender.guestTokenToSet, {
            isProduction: config.isProduction,
          });
        }

        if (!cooldownCheck.allowed) {
          headers['Retry-After'] = String(cooldownCheck.retryAfterSeconds);
          sendJson(
            res,
            429,
            {
              error: `Cooldown active. Please wait ${cooldownCheck.retryAfterSeconds} seconds before sending another message.`,
              retryAfterSeconds: cooldownCheck.retryAfterSeconds,
            },
            headers
          );
          return;
        }

        const body = await parseJsonBody(req, 32 * 1024);
        const validation = validateChatMessage(body, { requireAuthorName: !user });
        if (!validation.ok) {
          sendJson(res, 400, { error: validation.error }, headers);
          return;
        }

        const authorName = user ? user.name : validation.value.authorName;
        chatCooldown.mark(sender.keys);

        const created = await store.createChatMessage({
          authorId: sender.authorId,
          authorName,
          authorRole: sender.authorRole,
          topic: validation.value.topic,
          message: validation.value.message,
        });

        sendJson(
          res,
          201,
          {
            message: serializeChatForClient(created),
            cooldownSeconds: Math.ceil(config.chatCooldownMs / 1000),
          },
          headers
        );
        return;
      }

      // Open Study Chat: Admin moderation delete
      const chatDeleteMatch = /^\/api\/chat\/([^/]+)$/.exec(pathname);
      if (method === 'DELETE' && chatDeleteMatch) {
        const user = await getAuthenticatedUser(req);
        if (!user) {
          sendJson(res, 401, { error: 'Admin authentication required.' });
          return;
        }
        if (user.role !== 'admin') {
          sendJson(res, 403, { error: 'Forbidden: only admins can remove chat messages.' });
          return;
        }
        const messageId = decodeURIComponent(chatDeleteMatch[1]);
        const deleted = await store.deleteChatMessage(messageId);
        if (!deleted) {
          sendJson(res, 404, { error: 'Chat message not found.' });
          return;
        }
        sendJson(res, 200, { ok: true });
        return;
      }

      // Student: List own requests
      if (method === 'GET' && pathname === '/api/requests') {
        const user = await getAuthenticatedUser(req);
        if (!user) {
          sendJson(res, 401, { error: 'Please sign in to view your requests.' });
          return;
        }
        const items = await store.listRequestsByStudent(user.id);
        sendJson(res, 200, { requests: items.map(serializeRequestForClient) });
        return;
      }

      // Student: Create assignment request with optional file upload
      if (method === 'POST' && pathname === '/api/requests') {
        const user = await getAuthenticatedUser(req);
        if (!user) {
          sendJson(res, 401, { error: 'Please sign in before submitting a request.' });
          return;
        }

        const contentType = req.headers['content-type'] || '';
        let fields = {};
        let uploadedFile = null;

        if (contentType.includes('multipart/form-data')) {
          const parsed = await parseMultipartForm(req, config.maxUploadBytes + 512 * 1024);
          fields = parsed.fields;
          uploadedFile = parsed.files.attachment || null;
        } else {
          fields = await parseJsonBody(req, 64 * 1024);
        }

        const reqValidation = validateAssignmentRequest(fields);
        if (!reqValidation.ok) {
          sendJson(res, 400, { error: reqValidation.error });
          return;
        }

        const fileValidation = validateUploadedFile(uploadedFile, config.maxUploadBytes);
        if (!fileValidation.ok) {
          sendJson(res, 400, { error: fileValidation.error });
          return;
        }

        let attachmentMeta = null;
        if (fileValidation.value) {
          const storedFilename = `${crypto.randomUUID()}${fileValidation.value.ext}`;
          const destination = path.join(config.uploadDir, storedFilename);
          fs.writeFileSync(destination, fileValidation.value.buffer);
          attachmentMeta = {
            originalName: fileValidation.value.originalName,
            storedFilename,
            mimeType: fileValidation.value.mimeType,
            size: fileValidation.value.size,
          };
        }

        const created = await store.createRequest({
          studentId: user.id,
          studentName: user.name,
          studentEmail: user.email,
          ...reqValidation.value,
          attachment: attachmentMeta,
        });

        sendJson(res, 201, { request: serializeRequestForClient(created) });
        return;
      }

      // Authorized file download (owning student or admin only)
      const fileMatch = /^\/api\/requests\/([^/]+)\/file$/.exec(pathname);
      if (method === 'GET' && fileMatch) {
        const user = await getAuthenticatedUser(req);
        if (!user) {
          sendJson(res, 401, { error: 'Authentication required to download files.' });
          return;
        }

        const requestId = decodeURIComponent(fileMatch[1]);
        const item = await store.findRequestById(requestId);
        if (!item || !item.attachment) {
          sendJson(res, 404, { error: 'Attachment not found.' });
          return;
        }

        if (user.role !== 'admin' && item.studentId !== user.id) {
          sendJson(res, 403, { error: 'You do not have permission to access this file.' });
          return;
        }

        const resolvedFile = path.resolve(config.uploadDir, path.basename(item.attachment.storedFilename));
        if (!resolvedFile.startsWith(path.resolve(config.uploadDir)) || !fs.existsSync(resolvedFile)) {
          sendJson(res, 404, { error: 'Stored file is no longer available.' });
          return;
        }

        const safeDownloadName = item.attachment.originalName.replace(/[^a-zA-Z0-9._-]/g, '_');
        const fileBuf = fs.readFileSync(resolvedFile);
        res.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': `attachment; filename="${safeDownloadName}"`,
          'Cache-Control': 'no-store',
          ...BASE_SECURITY_HEADERS,
        });
        res.end(fileBuf);
        return;
      }

      // Admin: List all requests
      if (method === 'GET' && pathname === '/api/admin/requests') {
        const user = await getAuthenticatedUser(req);
        if (!user) {
          sendJson(res, 401, { error: 'Admin authentication required.' });
          return;
        }
        if (user.role !== 'admin') {
          sendJson(res, 403, { error: 'Forbidden: admin access required.' });
          return;
        }

        const statusFilter = (parsedUrl.searchParams.get('status') || '').trim();
        if (statusFilter && !REQUEST_STATUSES.has(statusFilter)) {
          sendJson(res, 400, { error: 'Invalid status filter.' });
          return;
        }
        const search = (parsedUrl.searchParams.get('search') || '').trim();
        const items = await store.listAllRequests({ status: statusFilter, search });
        sendJson(res, 200, { requests: items.map(serializeRequestForClient) });
        return;
      }

      // Admin: Update request status and educational mentor notes
      const adminPatchMatch = /^\/api\/admin\/requests\/([^/]+)$/.exec(pathname);
      if (method === 'PATCH' && adminPatchMatch) {
        const user = await getAuthenticatedUser(req);
        if (!user) {
          sendJson(res, 401, { error: 'Admin authentication required.' });
          return;
        }
        if (user.role !== 'admin') {
          sendJson(res, 403, { error: 'Forbidden: admin access required.' });
          return;
        }

        const body = await parseJsonBody(req, 64 * 1024);
        const validation = validateAdminUpdate(body);
        if (!validation.ok) {
          sendJson(res, 400, { error: validation.error });
          return;
        }

        const requestId = decodeURIComponent(adminPatchMatch[1]);
        const updated = await store.updateRequestByAdmin(requestId, {
          status: validation.value.status,
          mentorNotes: validation.value.mentorNotes,
          reviewerName: user.name,
        });

        if (!updated) {
          sendJson(res, 404, { error: 'Assignment request not found.' });
          return;
        }

        sendJson(res, 200, { request: serializeRequestForClient(updated) });
        return;
      }

      sendJson(res, 404, { error: 'Route not found.' });
    } catch (err) {
      const status = err.statusCode || 500;
      const message = status >= 500 ? 'Internal server error.' : err.message;
      if (status >= 500) {
        console.error('[AssignmentWala server error]', err);
      }
      sendJson(res, status, { error: message });
    }
  });

  return { server, config, store };
}

const isMainModule =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  const { server, config } = await createServer();
  server.listen(config.port, '127.0.0.1', () => {
    console.log(`AssignmentWala server running at http://127.0.0.1:${config.port}`);
    if (config.ephemeralSecret) {
      console.warn(
        '[Notice] SESSION_SECRET is not set in .env; using an ephemeral secret for this run.'
      );
    }
    if (!config.adminEmail || !config.adminPassword) {
      console.warn(
        '[Notice] ADMIN_EMAIL / ADMIN_PASSWORD not set in .env. Copy .env.example to .env to enable admin login.'
      );
    }
  });
}
