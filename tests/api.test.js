import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

import http from 'node:http';
import { createServer } from '../src/localServer.js';
import { createSupabaseStore } from '../src/supabaseStore.js';
import vercelHandler from '../api/index.js';

function futureIso(daysAhead = 3) {
  return new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000).toISOString();
}

function buildMultipartPayload(fields, file) {
  const boundary = `----AWTestBoundary${crypto.randomBytes(6).toString('hex')}`;
  const chunks = [];

  for (const [name, value] of Object.entries(fields)) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`
      )
    );
  }

  if (file) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${file.fieldName}"; filename="${file.filename}"\r\nContent-Type: ${file.mimeType}\r\n\r\n`
      )
    );
    chunks.push(file.buffer);
    chunks.push(Buffer.from('\r\n'));
  }

  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat(chunks),
  };
}

function extractCookie(res) {
  const raw = res.headers.get('set-cookie');
  if (!raw) return '';
  return raw.split(';')[0];
}

test('AssignmentWala MVP end-to-end API, RBAC, and upload security', async (t) => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-test-'));
  const dataDir = path.join(tmpRoot, 'data');
  const uploadDir = path.join(tmpRoot, 'uploads');

  const { server } = await createServer({
    rootDir: process.cwd(),
    port: 0,
    sessionSecret: 'test-session-secret-32-bytes-minimum-1234',
    dataDir,
    uploadDir,
    maxUploadBytes: 1024 * 1024, // 1 MB for fast boundary tests
    maxUploadMb: 1,
    adminEmail: 'mentor@assignmentwala.test',
    adminPassword: 'AdminPassword123',
    adminName: 'Lead Mentor',
    isProduction: false,
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  // 1. Public allowlist serves all frontend assets, blocks private backend files
  for (const publicPath of [
    '/',
    '/auth.html',
    '/dashboard.html',
    '/admin.html',
    '/chat.html',
    '/practice.html',
    '/style.css',
    '/script.js',
    '/portal.js',
    '/admin.js',
    '/chat.js',
    '/practice.js',
    '/practice-worker.js',
    '/api/health',
  ]) {
    const res = await fetch(`${baseUrl}${publicPath}`);
    assert.equal(res.status, 200, `Expected 200 for ${publicPath}`);
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    if (publicPath === '/practice-worker.js') {
      assert.match(res.headers.get('content-security-policy'), /connect-src 'none'/);
    } else {
      assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
    }
  }

  // Cross-origin mutating requests are blocked
  const csrfRes = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'https://malicious.example',
    },
    body: JSON.stringify({ authorName: 'Attacker', message: 'CSRF test' }),
  });
  assert.equal(csrfRes.status, 403);
  const homeRes = await fetch(`${baseUrl}/`);
  const homeHtml = await homeRes.text();
  assert.match(homeHtml, /AssignmentWala/);

  const leakedEnvRes = await fetch(`${baseUrl}/.env.example`);
  assert.equal(leakedEnvRes.status, 404);
  const leakedSrcRes = await fetch(`${baseUrl}/src/auth.js`);
  assert.equal(leakedSrcRes.status, 404);

  // 2. Unauthenticated requests are rejected
  const unauthReqRes = await fetch(`${baseUrl}/api/requests`);
  assert.equal(unauthReqRes.status, 401);
  const unauthAdminRes = await fetch(`${baseUrl}/api/admin/requests`);
  assert.equal(unauthAdminRes.status, 401);

  // 3. Student signup validation & privilege-escalation prevention
  const weakSignupRes = await fetch(`${baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Student One',
      email: 'student1@example.com',
      password: 'short',
      educationLevel: 'undergraduate',
    }),
  });
  assert.equal(weakSignupRes.status, 400);

  const signupARes = await fetch(`${baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Student One',
      email: 'student1@example.com',
      password: 'Password123',
      educationLevel: 'undergraduate',
      role: 'admin', // Must be ignored on server!
    }),
  });
  assert.equal(signupARes.status, 201);
  const signupAData = await signupARes.json();
  assert.equal(signupAData.user.role, 'student');
  assert.equal(signupAData.user.passwordHash, undefined);
  const cookieA = extractCookie(signupARes);
  assert.ok(cookieA.startsWith('aw_session='));

  // Duplicate email fails cleanly
  const dupRes = await fetch(`${baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Duplicate',
      email: 'student1@example.com',
      password: 'Password123',
      educationLevel: 'undergraduate',
    }),
  });
  assert.equal(dupRes.status, 409);

  // 4. Reject invalid file magic bytes & disallowed extensions
  const spoofedPdf = buildMultipartPayload(
    {
      title: 'Linear Algebra Eigenvalues Help',
      subject: 'Mathematics',
      educationLevel: 'undergraduate',
      deadline: futureIso(2),
      instructions: 'Please help me outline how to verify eigenvalues and eigenvectors.',
    },
    {
      fieldName: 'attachment',
      filename: 'notes.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('NOT_A_REAL_PDF_FILE'),
    }
  );
  const spoofRes = await fetch(`${baseUrl}/api/requests`, {
    method: 'POST',
    headers: { Cookie: cookieA, 'Content-Type': spoofedPdf.contentType },
    body: spoofedPdf.body,
  });
  assert.equal(spoofRes.status, 400);

  const badExt = buildMultipartPayload(
    {
      title: 'Linear Algebra Eigenvalues Help',
      subject: 'Mathematics',
      educationLevel: 'undergraduate',
      deadline: futureIso(2),
      instructions: 'Please help me outline how to verify eigenvalues and eigenvectors.',
    },
    {
      fieldName: 'attachment',
      filename: 'payload.html',
      mimeType: 'text/html',
      buffer: Buffer.from('<script>alert(1)</script>'),
    }
  );
  const badExtRes = await fetch(`${baseUrl}/api/requests`, {
    method: 'POST',
    headers: { Cookie: cookieA, 'Content-Type': badExt.contentType },
    body: badExt.body,
  });
  assert.equal(badExtRes.status, 400);

  // Oversized file (> 1 MB test limit) is rejected
  const hugeTxt = buildMultipartPayload(
    {
      title: 'Oversized Upload Check',
      subject: 'Computer Science',
      educationLevel: 'undergraduate',
      deadline: futureIso(2),
      instructions: 'Testing that uploads larger than the configured limit are rejected.',
    },
    {
      fieldName: 'attachment',
      filename: 'huge.txt',
      mimeType: 'text/plain',
      buffer: Buffer.alloc(1024 * 1024 + 512, 'a'),
    }
  );
  const hugeRes = await fetch(`${baseUrl}/api/requests`, {
    method: 'POST',
    headers: { Cookie: cookieA, 'Content-Type': hugeTxt.contentType },
    body: hugeTxt.body,
  });
  assert.equal(hugeRes.status, 400);

  // 5. Create valid assignment request with real PDF magic header
  const validPdf = buildMultipartPayload(
    {
      title: 'Thermodynamics First Law Problem',
      subject: 'Physics',
      educationLevel: 'school_11_12',
      deadline: futureIso(4),
      instructions: 'I am confused about sign conventions for work done by vs on a gas.',
    },
    {
      fieldName: 'attachment',
      filename: 'syllabus-notes.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF'),
    }
  );
  const createRes = await fetch(`${baseUrl}/api/requests`, {
    method: 'POST',
    headers: { Cookie: cookieA, 'Content-Type': validPdf.contentType },
    body: validPdf.body,
  });
  assert.equal(createRes.status, 201);
  const createdData = await createRes.json();
  assert.equal(createdData.request.status, 'submitted');
  assert.match(createdData.request.studyOutline, /Study Approach Starter/);
  assert.equal(createdData.request.attachment.originalName, 'syllabus-notes.pdf');

  // Student A can download their own attachment safely
  const downloadARes = await fetch(`${baseUrl}${createdData.request.attachment.downloadUrl}`, {
    headers: { Cookie: cookieA },
  });
  assert.equal(downloadARes.status, 200);
  assert.equal(downloadARes.headers.get('x-content-type-options'), 'nosniff');
  assert.match(downloadARes.headers.get('content-disposition'), /attachment;/);

  // 6. Student B isolation & student RBAC against admin endpoints
  const signupBRes = await fetch(`${baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Student Two',
      email: 'student2@example.com',
      password: 'Password456',
      educationLevel: 'school_9_10',
    }),
  });
  assert.equal(signupBRes.status, 201);
  const cookieB = extractCookie(signupBRes);

  const listBRes = await fetch(`${baseUrl}/api/requests`, { headers: { Cookie: cookieB } });
  assert.equal(listBRes.status, 200);
  const listBData = await listBRes.json();
  assert.equal(listBData.requests.length, 0);

  const stealFileRes = await fetch(`${baseUrl}${createdData.request.attachment.downloadUrl}`, {
    headers: { Cookie: cookieB },
  });
  assert.equal(stealFileRes.status, 403);

  const studentAdminRes = await fetch(`${baseUrl}/api/admin/requests`, {
    headers: { Cookie: cookieB },
  });
  assert.equal(studentAdminRes.status, 403);

  // 7. Admin login, review queue, file download, and educational guidance update
  const adminLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'mentor@assignmentwala.test',
      password: 'AdminPassword123',
    }),
  });
  assert.equal(adminLoginRes.status, 200);
  const adminLoginData = await adminLoginRes.json();
  assert.equal(adminLoginData.user.role, 'admin');
  const adminCookie = extractCookie(adminLoginRes);

  const adminQueueRes = await fetch(`${baseUrl}/api/admin/requests?search=Thermodynamics`, {
    headers: { Cookie: adminCookie },
  });
  assert.equal(adminQueueRes.status, 200);
  const adminQueueData = await adminQueueRes.json();
  assert.equal(adminQueueData.requests.length, 1);

  const adminDownloadRes = await fetch(`${baseUrl}${createdData.request.attachment.downloadUrl}`, {
    headers: { Cookie: adminCookie },
  });
  assert.equal(adminDownloadRes.status, 200);

  const patchRes = await fetch(`${baseUrl}/api/admin/requests/${createdData.request.id}`, {
    method: 'PATCH',
    headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      status: 'guidance_ready',
      mentorNotes:
        'Start from ΔU = Q - W (physics convention) vs ΔU = Q + W (chemistry convention). Check which textbook convention your class uses.',
    }),
  });
  assert.equal(patchRes.status, 200);
  const patchedData = await patchRes.json();
  assert.equal(patchedData.request.status, 'guidance_ready');
  assert.equal(patchedData.request.reviewedBy, 'Lead Mentor');

  // Student A sees updated status & mentor notes
  const listARes = await fetch(`${baseUrl}/api/requests`, { headers: { Cookie: cookieA } });
  assert.equal(listARes.status, 200);
  const listAData = await listARes.json();
  assert.equal(listAData.requests[0].status, 'guidance_ready');
  assert.match(listAData.requests[0].mentorNotes, /ΔU = Q - W/);

  // 8. Wrong password fails and logout clears session
  const badLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'student1@example.com',
      password: 'WrongPassword1',
    }),
  });
  assert.equal(badLoginRes.status, 401);

  const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: { Cookie: cookieA },
  });
  assert.equal(logoutRes.status, 200);
  assert.match(logoutRes.headers.get('set-cookie'), /Max-Age=0/);

  // 9. Open Study Chat & server-enforced 30-second cooldown
  const guestReadRes = await fetch(`${baseUrl}/api/chat`);
  assert.equal(guestReadRes.status, 200);
  const guestCookie = extractCookie(guestReadRes);
  assert.ok(guestCookie.startsWith('aw_chat_guest='));

  const guestPost1 = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: guestCookie },
    body: JSON.stringify({
      authorName: 'GuestLearner',
      topic: 'Mathematics',
      message: 'How do you remember the chain rule in calculus?',
    }),
  });
  assert.equal(guestPost1.status, 201);
  const guestMsgData = await guestPost1.json();
  assert.equal(guestMsgData.cooldownSeconds, 30);

  // Immediate second send by guest is blocked by 30s cooldown
  const guestPost2 = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: guestCookie },
    body: JSON.stringify({
      authorName: 'GuestLearner',
      topic: 'Mathematics',
      message: 'Second message right away should be cooled down.',
    }),
  });
  assert.equal(guestPost2.status, 429);
  assert.ok(Number(guestPost2.headers.get('retry-after')) >= 1);

  // Signed-in Student B can post once, then faces their own 30s cooldown
  const studentPost1 = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieB },
    body: JSON.stringify({
      topic: 'Physics',
      message: 'Break complex problems into knowns and unknowns first!',
    }),
  });
  assert.equal(studentPost1.status, 201);
  const studentPost1Data = await studentPost1.json();
  assert.equal(studentPost1Data.message.authorRole, 'student');

  const studentPost2 = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieB },
    body: JSON.stringify({
      topic: 'Physics',
      message: 'Trying to double-post immediately.',
    }),
  });
  assert.equal(studentPost2.status, 429);

  // Student cannot delete chat messages; admin can
  const studentDelRes = await fetch(
    `${baseUrl}/api/chat/${encodeURIComponent(studentPost1Data.message.id)}`,
    {
      method: 'DELETE',
      headers: { Cookie: cookieB },
    }
  );
  assert.equal(studentDelRes.status, 403);

  const adminDelRes = await fetch(
    `${baseUrl}/api/chat/${encodeURIComponent(studentPost1Data.message.id)}`,
    {
      method: 'DELETE',
      headers: { Cookie: adminCookie },
    }
  );
  assert.equal(adminDelRes.status, 200);

  // 10. B.Tech Coding Lab problems & student progress saving
  const problemsRes = await fetch(`${baseUrl}/api/practice/problems`);
  assert.equal(problemsRes.status, 200);
  const problemsData = await problemsRes.json();
  assert.ok(problemsData.problems.length >= 6);

  const unauthAttemptRes = await fetch(`${baseUrl}/api/practice/attempts`);
  assert.equal(unauthAttemptRes.status, 401);

  const saveAttemptRes = await fetch(`${baseUrl}/api/practice/attempts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieB },
    body: JSON.stringify({
      problemId: 'two-sum-indices',
      language: 'javascript',
      code: 'function twoSum(nums, target) { return [0, 1]; }',
      passedCount: 4,
      totalCount: 4,
    }),
  });
  assert.equal(saveAttemptRes.status, 201);
  const savedAttemptData = await saveAttemptRes.json();
  assert.equal(savedAttemptData.attempt.solved, true);

  const listAttemptsRes = await fetch(`${baseUrl}/api/practice/attempts`, {
    headers: { Cookie: cookieB },
  });
  assert.equal(listAttemptsRes.status, 200);
  const listAttemptsData = await listAttemptsRes.json();
  assert.equal(listAttemptsData.attempts.length, 1);
});

test('Auth endpoint rate limiting blocks excessive attempts with 429', async (t) => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-rate-'));
  const { server } = await createServer({
    rootDir: process.cwd(),
    port: 0,
    sessionSecret: 'test-session-secret-32-bytes-minimum-1234',
    dataDir: path.join(tmpRoot, 'data'),
    uploadDir: path.join(tmpRoot, 'uploads'),
    authRateLimitMax: 3,
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  for (let i = 0; i < 3; i += 1) {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nobody@example.com', password: 'WrongPassword1' }),
    });
    assert.equal(res.status, 401);
  }

  const blocked = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'nobody@example.com', password: 'WrongPassword1' }),
  });
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get('retry-after')) >= 1);
});

test('Vercel unconfigured mode returns 503 cleanly without EROFS disk errors', async (t) => {
  const { server } = await createServer({
    rootDir: process.cwd(),
    isVercel: true,
    hasSupabase: false,
    supabaseUrl: '',
    supabaseServiceRoleKey: '',
    sessionSecret: 'test-session-secret-32-bytes-minimum-1234',
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const healthRes = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.status, 'misconfigured');
  assert.equal(health.storageBackend, 'unconfigured');

  const reqRes = await fetch(`${baseUrl}/api/requests`);
  assert.equal(reqRes.status, 503);
});

test('api/index.js Vercel handler normalizes rewritten ?path= URLs cleanly', async (t) => {
  const prevVercel = process.env.VERCEL;
  process.env.VERCEL = '1';

  const server = http.createServer((req, res) => vercelHandler(req, res));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  t.after(async () => {
    if (prevVercel === undefined) {
      delete process.env.VERCEL;
    } else {
      process.env.VERCEL = prevVercel;
    }
    await new Promise((resolve) => server.close(resolve));
  });

  const res = await fetch(`${baseUrl}/api/index?path=practice/problems`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(Array.isArray(data.problems) && data.problems.length >= 6);
});

test('Supabase store adapter handles users, requests, storage, and chat via REST API', async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), method: options.method || 'GET', headers: options.headers || {} });

    if (String(url).includes('/rest/v1/aw_users?email=eq.')) {
      return new Response(JSON.stringify([]), { status: 200 });
    }
    if (String(url).endsWith('/rest/v1/aw_users') && options.method === 'POST') {
      const body = JSON.parse(options.body);
      return new Response(
        JSON.stringify([
          {
            id: 'user-uuid-1',
            name: body.name,
            email: body.email,
            password_hash: body.password_hash,
            role: body.role,
            education_level: body.education_level,
            created_at: '2026-12-11T00:00:00Z',
          },
        ]),
        { status: 201 }
      );
    }
    if (String(url).includes('/storage/v1/object/assignment-attachments/file1.pdf') && options.method === 'POST') {
      return new Response(JSON.stringify({ Key: 'assignment-attachments/file1.pdf' }), { status: 200 });
    }
    if (String(url).includes('/storage/v1/object/assignment-attachments/file1.pdf') && options.method === 'GET') {
      return new Response(Buffer.from('%PDF-1.4\n'), { status: 200 });
    }
    if (String(url).includes('/rest/v1/aw_chat_messages?author_id=eq.')) {
      return new Response(JSON.stringify([{ created_at: new Date().toISOString() }]), { status: 200 });
    }

    return new Response(JSON.stringify([]), { status: 200 });
  };

  try {
    const store = createSupabaseStore({
      supabaseUrl: 'https://demo.supabase.co',
      serviceRoleKey: 'service-role-secret-test',
    });

    const user = await store.createUser({
      name: 'Dharm Raj',
      email: 'dharm@example.com',
      passwordHash: 'scrypt$00$00',
      role: 'student',
      educationLevel: 'btech',
    });
    assert.equal(user.id, 'user-uuid-1');
    assert.equal(user.educationLevel, 'btech');

    await store.saveUploadedFile('file1.pdf', Buffer.from('%PDF-1.4\n'), 'application/pdf');
    const downloaded = await store.readUploadedFile('file1.pdf');
    assert.equal(downloaded.toString('utf8'), '%PDF-1.4\n');

    const lastTs = await store.getLastChatMessageAt('user-uuid-1');
    assert.ok(typeof lastTs === 'number' && lastTs > 0);
    assert.ok(calls.some((c) => c.headers.apikey === 'service-role-secret-test'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
