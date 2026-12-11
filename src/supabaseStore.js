/**
 * Supabase Free Tier backend adapter using Node 20 built-in fetch.
 * Uses SUPABASE_SERVICE_ROLE_KEY strictly on the server (never in browser code).
 */

import { buildEducationalStudyOutline } from './store.js';

export function createSupabaseStore({ supabaseUrl, serviceRoleKey }) {
  const baseUrl = supabaseUrl.replace(/\/+$/, '');
  const restBase = `${baseUrl}/rest/v1`;
  const storageBase = `${baseUrl}/storage/v1`;
  const bucket = 'assignment-attachments';

  function authHeaders(extra = {}) {
    return {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      ...extra,
    };
  }

  async function rest(pathAndQuery, options = {}) {
    const response = await fetch(`${restBase}${pathAndQuery}`, {
      ...options,
      headers: authHeaders({
        'Content-Type': 'application/json',
        ...options.headers,
      }),
    });

    const text = await response.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }

    if (!response.ok) {
      const msg = (data && (data.message || data.error_description || data.error)) || `Supabase error (${response.status})`;
      const err = new Error(msg);
      err.statusCode = response.status === 409 ? 409 : 502;
      throw err;
    }

    return data;
  }

  function mapUser(row) {
    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      passwordHash: row.password_hash,
      role: row.role,
      educationLevel: row.education_level,
      createdAt: row.created_at,
    };
  }

  function mapRequest(row) {
    if (!row) return null;
    return {
      id: row.id,
      studentId: row.student_id,
      studentName: row.student_name,
      studentEmail: row.student_email,
      title: row.title,
      subject: row.subject,
      educationLevel: row.education_level,
      instructions: row.instructions,
      deadline: row.deadline,
      status: row.status,
      studyOutline: row.study_outline || '',
      mentorNotes: row.mentor_notes || '',
      reviewedBy: row.reviewed_by || null,
      attachment: row.attachment_stored_name
        ? {
            originalName: row.attachment_original_name,
            storedFilename: row.attachment_stored_name,
            mimeType: row.attachment_mime_type || 'application/octet-stream',
            size: row.attachment_size || 0,
          }
        : null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  function mapChat(row) {
    return {
      id: row.id,
      authorId: row.author_id,
      authorName: row.author_name,
      authorRole: row.author_role,
      topic: row.topic,
      message: row.message,
      createdAt: row.created_at,
    };
  }

  function mapAttempt(row) {
    return {
      id: row.id,
      studentId: row.student_id,
      problemId: row.problem_id,
      language: row.language,
      code: row.code,
      passedCount: row.passed_count,
      totalCount: row.total_count,
      solved: row.solved,
      updatedAt: row.updated_at,
    };
  }

  return {
    async findUserByEmail(email) {
      const normalized = encodeURIComponent(email.toLowerCase());
      const rows = await rest(`/aw_users?email=eq.${normalized}&limit=1`);
      return mapUser(rows && rows[0]);
    },

    async findUserById(id) {
      const rows = await rest(`/aw_users?id=eq.${encodeURIComponent(id)}&limit=1`);
      return mapUser(rows && rows[0]);
    },

    async createUser({ name, email, passwordHash, role = 'student', educationLevel = 'undergraduate' }) {
      const existing = await this.findUserByEmail(email);
      if (existing) {
        const err = new Error('An account with this email already exists.');
        err.statusCode = 409;
        throw err;
      }
      const rows = await rest('/aw_users', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          name,
          email: email.toLowerCase(),
          password_hash: passwordHash,
          role,
          education_level: educationLevel,
        }),
      });
      return mapUser(rows[0]);
    },

    async ensureSeedAdmin({ name, email, passwordHash }) {
      if (!email || !passwordHash) return null;
      const existing = await this.findUserByEmail(email);
      if (existing) {
        const rows = await rest(`/aw_users?id=eq.${encodeURIComponent(existing.id)}`, {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({
            role: 'admin',
            name: name || existing.name,
            password_hash: passwordHash,
          }),
        });
        return mapUser(rows[0]);
      }

      const rows = await rest('/aw_users', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          name: name || 'AssignmentWala Mentor',
          email: email.toLowerCase(),
          password_hash: passwordHash,
          role: 'admin',
          education_level: 'other',
        }),
      });
      return mapUser(rows[0]);
    },

    async saveUploadedFile(storedFilename, buffer, mimeType) {
      const res = await fetch(`${storageBase}/object/${bucket}/${encodeURIComponent(storedFilename)}`, {
        method: 'POST',
        headers: authHeaders({
          'Content-Type': mimeType || 'application/octet-stream',
          'x-upsert': 'false',
        }),
        body: buffer,
      });

      if (!res.ok) {
        const msg = await res.text();
        const err = new Error(`Failed to store uploaded file in Supabase Storage: ${msg}`);
        err.statusCode = 502;
        throw err;
      }
    },

    async readUploadedFile(storedFilename) {
      const res = await fetch(`${storageBase}/object/${bucket}/${encodeURIComponent(storedFilename)}`, {
        method: 'GET',
        headers: authHeaders(),
      });
      if (res.status === 404) return null;
      if (!res.ok) {
        const err = new Error('Failed to fetch file from Supabase Storage.');
        err.statusCode = 502;
        throw err;
      }
      return Buffer.from(await res.arrayBuffer());
    },

    async createRequest({
      studentId,
      studentName,
      studentEmail,
      title,
      subject,
      educationLevel,
      instructions,
      deadline,
      attachment,
    }) {
      const studyOutline = buildEducationalStudyOutline({
        title,
        subject,
        educationLevel,
        instructions,
      });

      const rows = await rest('/aw_requests', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          student_id: studentId,
          student_name: studentName,
          student_email: studentEmail,
          title,
          subject,
          education_level: educationLevel,
          instructions,
          deadline,
          status: 'submitted',
          study_outline: studyOutline,
          mentor_notes: '',
          attachment_original_name: attachment ? attachment.originalName : null,
          attachment_stored_name: attachment ? attachment.storedFilename : null,
          attachment_mime_type: attachment ? attachment.mimeType : null,
          attachment_size: attachment ? attachment.size : null,
        }),
      });
      return mapRequest(rows[0]);
    },

    async listRequestsByStudent(studentId) {
      const rows = await rest(
        `/aw_requests?student_id=eq.${encodeURIComponent(studentId)}&order=created_at.desc`
      );
      return rows.map(mapRequest);
    },

    async listAllRequests({ status = '', search = '' } = {}) {
      let query = '/aw_requests?order=created_at.desc';
      if (status) {
        query += `&status=eq.${encodeURIComponent(status)}`;
      }
      const rows = await rest(query);
      let items = rows.map(mapRequest);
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
      const rows = await rest(`/aw_requests?id=eq.${encodeURIComponent(id)}&limit=1`);
      return mapRequest(rows && rows[0]);
    },

    async updateRequestByAdmin(id, { status, mentorNotes, reviewerName }) {
      const rows = await rest(`/aw_requests?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          status,
          mentor_notes: mentorNotes,
          reviewed_by: reviewerName,
          updated_at: new Date().toISOString(),
        }),
      });
      return mapRequest(rows && rows[0]);
    },

    async listChatMessages(limit = 60) {
      const safeLimit = Math.min(Math.max(Number(limit) || 60, 1), 200);
      const rows = await rest(`/aw_chat_messages?order=created_at.desc&limit=${safeLimit}`);
      return rows.reverse().map(mapChat);
    },

    async getLastChatMessageAt(authorId) {
      if (!authorId) return null;
      const rows = await rest(
        `/aw_chat_messages?author_id=eq.${encodeURIComponent(authorId)}&select=created_at&order=created_at.desc&limit=1`
      );
      return rows && rows[0] ? new Date(rows[0].created_at).getTime() : null;
    },

    async createChatMessage({ authorId, authorName, authorRole, topic, message }) {
      const rows = await rest('/aw_chat_messages', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          author_id: authorId,
          author_name: authorName,
          author_role: authorRole,
          topic,
          message,
        }),
      });
      return mapChat(rows[0]);
    },

    async deleteChatMessage(id) {
      const rows = await rest(`/aw_chat_messages?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Prefer: 'return=representation' },
      });
      return Array.isArray(rows) && rows.length > 0;
    },

    async listPracticeAttemptsByStudent(studentId) {
      const rows = await rest(
        `/aw_practice_attempts?student_id=eq.${encodeURIComponent(studentId)}&order=updated_at.desc`
      );
      return rows.map(mapAttempt);
    },

    async savePracticeAttempt({ studentId, problemId, language, code, passedCount, totalCount, solved }) {
      const rows = await rest('/aw_practice_attempts?on_conflict=student_id,problem_id', {
        method: 'POST',
        headers: {
          Prefer: 'resolution=merge-duplicates,return=representation',
        },
        body: JSON.stringify({
          student_id: studentId,
          problem_id: problemId,
          language,
          code,
          passed_count: passedCount,
          total_count: totalCount,
          solved,
          updated_at: new Date().toISOString(),
        }),
      });
      return mapAttempt(rows[0]);
    },
  };
}

