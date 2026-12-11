import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();

const jsFiles = [
  'api/index.js',
  'script.js',
  'portal.js',
  'admin.js',
  'chat.js',
  'practice.js',
  'practice-worker.js',
  'src/localServer.js',
  'src/router.js',
  'src/env.js',
  'src/auth.js',
  'src/rateLimit.js',
  'src/validation.js',
  'src/multipart.js',
  'src/store.js',
  'src/supabaseStore.js',
  'src/practiceProblems.js',
  'tests/api.test.js',
  'scripts/check.mjs',
];

JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));

for (const rel of jsFiles) {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) {
    throw new Error(`Missing expected file: ${rel}`);
  }
  execFileSync(process.execPath, ['--check', full], { stdio: 'inherit' });
}

const publicClientFiles = [
  'index.html',
  'auth.html',
  'dashboard.html',
  'admin.html',
  'chat.html',
  'practice.html',
  'script.js',
  'portal.js',
  'admin.js',
  'chat.js',
  'practice.js',
  'practice-worker.js',
];
for (const rel of publicClientFiles) {
  const content = fs.readFileSync(path.join(root, rel), 'utf8');
  if (content.includes('SUPABASE_SERVICE_ROLE_KEY')) {
    throw new Error(`Security check failed: ${rel} references SUPABASE_SERVICE_ROLE_KEY`);
  }
}

console.log(`Syntax and client-security check passed for ${jsFiles.length} JS files and ${publicClientFiles.length} client files.`);

