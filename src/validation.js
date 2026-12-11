import path from 'node:path';

export const EDUCATION_LEVELS = new Set([
  'school_6_8',
  'school_9_10',
  'school_11_12',
  'btech',
  'undergraduate',
  'diploma',
  'other',
]);

export const REQUEST_STATUSES = new Set([
  'submitted',
  'in_review',
  'needs_clarification',
  'guidance_ready',
  'completed',
]);

const ALLOWED_FILE_RULES = {
  '.pdf': {
    mimeTypes: new Set(['application/pdf']),
    matchesMagic(buf) {
      return buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-';
    },
  },
  '.png': {
    mimeTypes: new Set(['image/png']),
    matchesMagic(buf) {
      return (
        buf.length >= 8 &&
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47
      );
    },
  },
  '.jpg': {
    mimeTypes: new Set(['image/jpeg', 'image/pjpeg']),
    matchesMagic(buf) {
      return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    },
  },
  '.jpeg': {
    mimeTypes: new Set(['image/jpeg', 'image/pjpeg']),
    matchesMagic(buf) {
      return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    },
  },
  '.docx': {
    mimeTypes: new Set([
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/zip',
    ]),
    matchesMagic(buf) {
      return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
    },
  },
  '.txt': {
    mimeTypes: new Set(['text/plain']),
    matchesMagic(buf) {
      // Reject empty files or binary files containing NUL bytes
      if (buf.length === 0) return false;
      return !buf.includes(0x00);
    },
  },
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function cleanText(value) {
  if (typeof value !== 'string') return '';
  // Strip ASCII control chars except newline/tab so logs and UI stay clean
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
}

export function validateChatMessage(body = {}, { requireAuthorName = false } = {}) {
  const authorName = cleanText(body.authorName);
  const message = cleanText(body.message);
  const topic = cleanText(body.topic || 'General Study');

  if (requireAuthorName && (authorName.length < 2 || authorName.length > 30)) {
    return { ok: false, error: 'Display name must be between 2 and 30 characters.' };
  }
  if (topic.length < 2 || topic.length > 40) {
    return { ok: false, error: 'Topic must be between 2 and 40 characters.' };
  }
  if (message.length < 2 || message.length > 500) {
    return { ok: false, error: 'Chat message must be between 2 and 500 characters.' };
  }

  return {
    ok: true,
    value: {
      authorName,
      topic,
      message,
    },
  };
}

const PRACTICE_LANGUAGES = new Set(['javascript', 'python', 'cpp']);

export function validatePracticeAttempt(body = {}, validProblemIds = new Set()) {
  const problemId = cleanText(body.problemId);
  const language = cleanText(body.language || 'javascript').toLowerCase();
  const code = typeof body.code === 'string' ? body.code : '';
  const passedCount = Number(body.passedCount);
  const totalCount = Number(body.totalCount);

  if (!validProblemIds.has(problemId)) {
    return { ok: false, error: 'Unknown coding lab problem.' };
  }
  if (!PRACTICE_LANGUAGES.has(language)) {
    return { ok: false, error: 'Unsupported coding language.' };
  }
  if (code.trim().length < 5 || code.length > 10000) {
    return { ok: false, error: 'Code must be between 5 and 10,000 characters.' };
  }
  if (
    !Number.isInteger(passedCount) ||
    !Number.isInteger(totalCount) ||
    totalCount <= 0 ||
    passedCount < 0 ||
    passedCount > totalCount
  ) {
    return { ok: false, error: 'Invalid test summary counts.' };
  }

  return {
    ok: true,
    value: {
      problemId,
      language,
      code,
      passedCount,
      totalCount,
      solved: passedCount === totalCount,
    },
  };
}

export function validateSignup(body = {}) {
  const name = cleanText(body.name);
  const email = cleanText(body.email).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  const educationLevel = cleanText(body.educationLevel || 'undergraduate');

  if (name.length < 2 || name.length > 80) {
    return { ok: false, error: 'Full name must be between 2 and 80 characters.' };
  }
  if (!EMAIL_REGEX.test(email) || email.length > 120) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (password.length < 8 || password.length > 100) {
    return { ok: false, error: 'Password must be between 8 and 100 characters.' };
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return { ok: false, error: 'Password must include at least one letter and one number.' };
  }
  if (!EDUCATION_LEVELS.has(educationLevel)) {
    return { ok: false, error: 'Please select a valid education level.' };
  }

  return {
    ok: true,
    value: {
      name,
      email,
      password,
      educationLevel,
    },
  };
}

export function validateLogin(body = {}) {
  const email = cleanText(body.email).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';

  if (!EMAIL_REGEX.test(email) || !password) {
    return { ok: false, error: 'Email and password are required.' };
  }

  return { ok: true, value: { email, password } };
}

export function validateAssignmentRequest(body = {}) {
  const title = cleanText(body.title);
  const subject = cleanText(body.subject);
  const educationLevel = cleanText(body.educationLevel);
  const instructions = cleanText(body.instructions);
  const deadlineRaw = cleanText(body.deadline);

  if (title.length < 5 || title.length > 120) {
    return { ok: false, error: 'Assignment title must be between 5 and 120 characters.' };
  }
  if (subject.length < 2 || subject.length > 60) {
    return { ok: false, error: 'Subject must be between 2 and 60 characters.' };
  }
  if (!EDUCATION_LEVELS.has(educationLevel)) {
    return { ok: false, error: 'Please select a valid education level.' };
  }
  if (instructions.length < 20 || instructions.length > 4000) {
    return {
      ok: false,
      error: 'Instructions must be between 20 and 4000 characters so mentors can guide you clearly.',
    };
  }

  const deadlineDate = new Date(deadlineRaw);
  if (!deadlineRaw || Number.isNaN(deadlineDate.getTime())) {
    return { ok: false, error: 'Please provide a valid deadline date and time.' };
  }

  const now = Date.now();
  if (deadlineDate.getTime() < now - 5 * 60 * 1000) {
    return { ok: false, error: 'Deadline must be in the future.' };
  }
  if (deadlineDate.getTime() > now + 365 * 24 * 60 * 60 * 1000) {
    return { ok: false, error: 'Deadline must be within 12 months from today.' };
  }

  return {
    ok: true,
    value: {
      title,
      subject,
      educationLevel,
      instructions,
      deadline: deadlineDate.toISOString(),
    },
  };
}

export function validateAdminUpdate(body = {}) {
  const status = cleanText(body.status);
  const mentorNotes = cleanText(body.mentorNotes);

  if (!REQUEST_STATUSES.has(status)) {
    return { ok: false, error: 'Invalid request status.' };
  }
  if (mentorNotes.length > 4000) {
    return { ok: false, error: 'Mentor guidance notes must be 4000 characters or fewer.' };
  }

  return {
    ok: true,
    value: {
      status,
      mentorNotes,
    },
  };
}

export function validateUploadedFile(file, maxBytes) {
  if (!file) {
    return { ok: true, value: null };
  }

  const rawName = path.basename(file.filename || '').trim();
  const ext = path.extname(rawName).toLowerCase();
  const rule = ALLOWED_FILE_RULES[ext];

  if (!rule) {
    return {
      ok: false,
      error: 'Unsupported file type. Allowed formats: PDF, DOCX, TXT, PNG, JPG.',
    };
  }

  const normalizedMime = (file.mimeType || '').toLowerCase().split(';')[0].trim();
  if (normalizedMime && !rule.mimeTypes.has(normalizedMime)) {
    return {
      ok: false,
      error: 'Uploaded file MIME type does not match its extension.',
    };
  }

  if (!Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    return { ok: false, error: 'Uploaded file cannot be empty.' };
  }

  if (file.buffer.length > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    return { ok: false, error: `File exceeds the ${maxMb} MB upload limit.` };
  }

  if (!rule.matchesMagic(file.buffer)) {
    return {
      ok: false,
      error: 'File content failed verification. Please upload a valid PDF, DOCX, TXT, PNG, or JPG.',
    };
  }

  const safeBaseName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || `attachment${ext}`;

  return {
    ok: true,
    value: {
      originalName: safeBaseName,
      ext,
      mimeType: normalizedMime || 'application/octet-stream',
      size: file.buffer.length,
      buffer: file.buffer,
    },
  };
}

