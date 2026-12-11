import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/**
 * Generates an honest, rule-based educational study outline to help students
 * break down their assignment before human mentor review.
 */
export function buildEducationalStudyOutline({ title, subject, educationLevel, instructions }) {
  const words = instructions
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 4)
    .slice(0, 6);

  const keywords = words.length > 0 ? [...new Set(words)].join(', ') : subject;

  return [
    `Study Approach Starter for "${title}" (${subject})`,
    `1. Clarify the core goal: Re-read the prompt and list what is being asked (${keywords}).`,
    `2. Review foundation concepts (${educationLevel.replace(/_/g, ' ')}): Write 3-4 key definitions or formulas in your own words before drafting.`,
    `3. Structure your response: Introduction / Problem statement -> Step-by-step explanation or analysis -> Worked example or evidence -> Conclusion.`,
    `4. Self-check before submitting: Verify every rubric requirement and explain each step aloud so you fully understand it.`,
    `Note: This is a structured planning guide. A human mentor will review your request and post tailored guidance notes here.`,
  ].join('\n');
}

/**
 * Local JSON store with serialized writes and atomic rename.
 * Keeps a clean repository interface so swapping to Supabase later is straightforward.
 */
export function createStore(dataDir, uploadDir = path.resolve(dataDir, '..', 'uploads')) {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(uploadDir, { recursive: true });
  const dbPath = path.join(dataDir, 'db.json');

  if (!fs.existsSync(dbPath)) {
    fs.writeFileSync(
      dbPath,
      JSON.stringify({ users: [], requests: [], chatMessages: [], practiceAttempts: [] }, null, 2),
      'utf8'
    );
  }

  let writeQueue = Promise.resolve();

  function readDb() {
    const raw = fs.readFileSync(dbPath, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      requests: Array.isArray(parsed.requests) ? parsed.requests : [],
      chatMessages: Array.isArray(parsed.chatMessages) ? parsed.chatMessages : [],
      practiceAttempts: Array.isArray(parsed.practiceAttempts) ? parsed.practiceAttempts : [],
    };
  }

  function mutateDb(mutator) {
    const task = writeQueue.then(() => {
      const db = readDb();
      const result = mutator(db);
      const tmpPath = `${dbPath}.${crypto.randomUUID()}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
      fs.renameSync(tmpPath, dbPath);
      return result;
    });
    writeQueue = task.catch(() => {});
    return task;
  }

  return {
    async findUserByEmail(email) {
      const normalized = email.toLowerCase();
      return readDb().users.find((u) => u.email === normalized) || null;
    },

    async findUserById(id) {
      return readDb().users.find((u) => u.id === id) || null;
    },

    async createUser({ name, email, passwordHash, role = 'student', educationLevel = null }) {
      return mutateDb((db) => {
        const normalized = email.toLowerCase();
        if (db.users.some((u) => u.email === normalized)) {
          const err = new Error('An account with this email already exists.');
          err.statusCode = 409;
          throw err;
        }
        const user = {
          id: crypto.randomUUID(),
          name,
          email: normalized,
          passwordHash,
          role,
          educationLevel,
          createdAt: new Date().toISOString(),
        };
        db.users.push(user);
        return user;
      });
    },

    async ensureSeedAdmin({ name, email, passwordHash }) {
      if (!email || !passwordHash) return null;
      return mutateDb((db) => {
        const normalized = email.toLowerCase();
        const existing = db.users.find((u) => u.email === normalized);
        if (existing) {
          existing.role = 'admin';
          existing.name = name || existing.name;
          existing.passwordHash = passwordHash;
          return existing;
        }
        const admin = {
          id: crypto.randomUUID(),
          name: name || 'AssignmentWala Mentor',
          email: normalized,
          passwordHash,
          role: 'admin',
          educationLevel: null,
          createdAt: new Date().toISOString(),
        };
        db.users.push(admin);
        return admin;
      });
    },

    async saveUploadedFile(storedFilename, buffer) {
      const destination = path.resolve(uploadDir, path.basename(storedFilename));
      if (!destination.startsWith(path.resolve(uploadDir))) {
        throw new Error('Invalid upload path.');
      }
      fs.writeFileSync(destination, buffer);
    },

    async readUploadedFile(storedFilename) {
      const resolved = path.resolve(uploadDir, path.basename(storedFilename));
      if (!resolved.startsWith(path.resolve(uploadDir)) || !fs.existsSync(resolved)) {
        return null;
      }
      return fs.readFileSync(resolved);
    },

    async createRequest({ studentId, studentName, studentEmail, title, subject, educationLevel, instructions, deadline, attachment }) {
      return mutateDb((db) => {
        const now = new Date().toISOString();
        const request = {
          id: crypto.randomUUID(),
          studentId,
          studentName,
          studentEmail,
          title,
          subject,
          educationLevel,
          instructions,
          deadline,
          status: 'submitted',
          studyOutline: buildEducationalStudyOutline({ title, subject, educationLevel, instructions }),
          mentorNotes: '',
          attachment: attachment || null,
          createdAt: now,
          updatedAt: now,
        };
        db.requests.unshift(request);
        return request;
      });
    },

    async listRequestsByStudent(studentId) {
      return readDb().requests.filter((r) => r.studentId === studentId);
    },

    async listAllRequests({ status = '', search = '' } = {}) {
      let items = readDb().requests;
      if (status) {
        items = items.filter((r) => r.status === status);
      }
      if (search) {
        const q = search.toLowerCase();
        items = items.filter(
          (r) =>
            r.title.toLowerCase().includes(q) ||
            r.subject.toLowerCase().includes(q) ||
            r.studentName.toLowerCase().includes(q) ||
            r.studentEmail.toLowerCase().includes(q)
        );
      }
      return items;
    },

    async findRequestById(id) {
      return readDb().requests.find((r) => r.id === id) || null;
    },

    async updateRequestByAdmin(id, { status, mentorNotes, reviewerName }) {
      return mutateDb((db) => {
        const item = db.requests.find((r) => r.id === id);
        if (!item) return null;
        item.status = status;
        item.mentorNotes = mentorNotes;
        item.reviewedBy = reviewerName;
        item.updatedAt = new Date().toISOString();
        return item;
      });
    },

    async listChatMessages(limit = 60) {
      const messages = readDb().chatMessages;
      const safeLimit = Math.min(Math.max(Number(limit) || 60, 1), 200);
      return messages.slice(-safeLimit);
    },

    async getLastChatMessageAt(authorId) {
      if (!authorId) return null;
      const messages = readDb().chatMessages;
      for (let i = messages.length - 1; i >= 0; i -= 1) {
        if (messages[i].authorId === authorId) {
          return new Date(messages[i].createdAt).getTime();
        }
      }
      return null;
    },

    async createChatMessage({ authorId, authorName, authorRole, topic, message }) {
      return mutateDb((db) => {
        const entry = {
          id: crypto.randomUUID(),
          authorId,
          authorName,
          authorRole,
          topic,
          message,
          createdAt: new Date().toISOString(),
        };
        db.chatMessages.push(entry);
        if (db.chatMessages.length > 200) {
          db.chatMessages = db.chatMessages.slice(-200);
        }
        return entry;
      });
    },

    async deleteChatMessage(id) {
      return mutateDb((db) => {
        const index = db.chatMessages.findIndex((m) => m.id === id);
        if (index === -1) return false;
        db.chatMessages.splice(index, 1);
        return true;
      });
    },

    async listPracticeAttemptsByStudent(studentId) {
      return readDb().practiceAttempts.filter((a) => a.studentId === studentId);
    },

    async savePracticeAttempt({ studentId, problemId, language, code, passedCount, totalCount, solved }) {
      return mutateDb((db) => {
        const entry = {
          id: crypto.randomUUID(),
          studentId,
          problemId,
          language,
          code,
          passedCount,
          totalCount,
          solved,
          updatedAt: new Date().toISOString(),
        };
        const existingIdx = db.practiceAttempts.findIndex(
          (a) => a.studentId === studentId && a.problemId === problemId
        );
        if (existingIdx !== -1) {
          db.practiceAttempts[existingIdx] = entry;
        } else {
          db.practiceAttempts.unshift(entry);
        }
        return entry;
      });
    },
  };
}

