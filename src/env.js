import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/**
 * Loads key=value pairs from a local .env file into process.env
 * without overwriting variables that are already defined in the environment.
 */
export function loadDotEnv(envFilePath = path.resolve(process.cwd(), '.env')) {
  if (!fs.existsSync(envFilePath)) {
    return;
  }

  const raw = fs.readFileSync(envFilePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;

    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

export function getConfig(rootDir = process.cwd()) {
  const port = Number(process.env.PORT || 3000);
  const maxUploadMb = Math.min(Math.max(Number(process.env.MAX_UPLOAD_MB || 5), 1), 10);

  let sessionSecret = (process.env.SESSION_SECRET || '').trim();
  let ephemeralSecret = false;
  if (!sessionSecret) {
    // Ephemeral dev-only secret avoids hardcoding a guessable fallback string.
    sessionSecret = crypto.randomBytes(32).toString('hex');
    ephemeralSecret = true;
  }

  const dataDir = path.resolve(rootDir, process.env.DATA_DIR || './data');
  const uploadDir = path.resolve(rootDir, process.env.UPLOAD_DIR || './uploads');

  return {
    rootDir,
    port: Number.isFinite(port) && port >= 0 ? port : 3000,
    sessionSecret,
    ephemeralSecret,
    dataDir,
    uploadDir,
    maxUploadBytes: maxUploadMb * 1024 * 1024,
    maxUploadMb,
    adminEmail: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
    adminPassword: process.env.ADMIN_PASSWORD || '',
    adminName: (process.env.ADMIN_NAME || 'AssignmentWala Mentor').trim(),
    isProduction: process.env.NODE_ENV === 'production',
  };
}

