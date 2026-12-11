/* ==========================================================================
   AssignmentWala (AW) — Admin & Mentor Dashboard Controller
   ========================================================================== */

(function initAdminDashboard() {
  const { api, showAlert, clearAlert, formatStatusLabel, formatDate } = window.AW;

  const loginShell = document.getElementById('admin-login-shell');
  const forbiddenShell = document.getElementById('admin-forbidden');
  const adminContent = document.getElementById('admin-content');
  const adminBadge = document.getElementById('admin-badge');
  const logoutBtn = document.getElementById('admin-logout-btn');
  const switchBtn = document.getElementById('switch-to-admin-btn');

  const loginForm = document.getElementById('admin-login-form');
  const loginAlert = document.getElementById('admin-auth-alert');
  const adminAlert = document.getElementById('admin-alert');
  const listContainer = document.getElementById('admin-requests-list');
  const statusFilter = document.getElementById('filter-status');
  const searchInput = document.getElementById('filter-search');
  const applyFiltersBtn = document.getElementById('apply-filters-btn');
  const refreshBtn = document.getElementById('admin-refresh-btn');

  const STATUS_OPTIONS = [
    'submitted',
    'in_review',
    'needs_clarification',
    'guidance_ready',
    'completed',
  ];

  function createAdminCard(item) {
    const card = document.createElement('article');
    card.className = 'request-card';

    const head = document.createElement('div');
    head.className = 'request-card-head';

    const titleWrap = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'request-title';
    title.textContent = item.title;

    const studentInfo = document.createElement('div');
    studentInfo.style.fontSize = '0.86rem';
    studentInfo.style.color = 'var(--gold-300)';
    studentInfo.textContent = `${item.studentName} (${item.studentEmail})`;
    titleWrap.append(title, studentInfo);

    const badge = document.createElement('span');
    badge.className = `badge badge-${item.status}`;
    badge.textContent = formatStatusLabel(item.status);

    head.append(titleWrap, badge);

    const meta = document.createElement('div');
    meta.className = 'request-meta';
    for (const text of [
      `Subject: ${item.subject}`,
      `Level: ${item.educationLevel.replace(/_/g, ' ')}`,
      `Deadline: ${formatDate(item.deadline)}`,
      `Submitted: ${formatDate(item.createdAt)}`,
    ]) {
      const span = document.createElement('span');
      span.textContent = text;
      meta.appendChild(span);
    }

    const instructions = document.createElement('p');
    instructions.style.margin = '0';
    instructions.style.color = 'var(--text-secondary)';
    instructions.textContent = item.instructions;

    card.append(head, meta, instructions);

    if (item.attachment) {
      const fileRow = document.createElement('div');
      const link = document.createElement('a');
      link.href = item.attachment.downloadUrl;
      link.className = 'btn btn-ghost btn-sm';
      link.textContent = `Download Student File (${item.attachment.originalName})`;
      fileRow.appendChild(link);
      card.appendChild(fileRow);
    }

    const form = document.createElement('form');
    form.className = 'form-grid';
    form.style.paddingTop = '12px';
    form.style.borderTop = '1px solid var(--border-subtle)';

    const row = document.createElement('div');
    row.className = 'form-row-2';

    const statusField = document.createElement('div');
    statusField.className = 'field';
    const statusLabel = document.createElement('label');
    statusLabel.textContent = 'Review Status';
    const statusSelect = document.createElement('select');
    for (const value of STATUS_OPTIONS) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = formatStatusLabel(value);
      if (value === item.status) option.selected = true;
      statusSelect.appendChild(option);
    }
    statusField.append(statusLabel, statusSelect);

    const actionField = document.createElement('div');
    actionField.className = 'field';
    actionField.style.justifyContent = 'flex-end';
    const saveBtn = document.createElement('button');
    saveBtn.type = 'submit';
    saveBtn.className = 'btn btn-primary btn-sm';
    saveBtn.textContent = 'Save Review & Guidance';
    actionField.appendChild(saveBtn);

    row.append(statusField, actionField);

    const notesField = document.createElement('div');
    notesField.className = 'field';
    const notesLabel = document.createElement('label');
    notesLabel.textContent = 'Educational Guidance Notes (visible to student)';
    const notesArea = document.createElement('textarea');
    notesArea.placeholder =
      'Explain key concepts, outline the approach step-by-step, and suggest self-check questions (no ready-made answers for plagiarism).';
    notesArea.value = item.mentorNotes || '';
    notesField.append(notesLabel, notesArea);

    const inlineStatus = document.createElement('div');
    inlineStatus.className = 'alert hidden';
    inlineStatus.setAttribute('role', 'status');

    form.append(row, notesField, inlineStatus);

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearAlert(inlineStatus);
      saveBtn.disabled = true;

      try {
        await api(`/api/admin/requests/${encodeURIComponent(item.id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            status: statusSelect.value,
            mentorNotes: notesArea.value.trim(),
          }),
        });
        showAlert(inlineStatus, 'success', 'Review updated.');
        await loadQueue(false);
      } catch (err) {
        showAlert(inlineStatus, 'error', err.message);
      } finally {
        saveBtn.disabled = false;
      }
    });

    card.appendChild(form);
    return card;
  }

  function updateStats(allRequests) {
    document.getElementById('admin-stat-total').textContent = String(allRequests.length);
    document.getElementById('admin-stat-open').textContent = String(
      allRequests.filter((r) => r.status === 'submitted' || r.status === 'in_review').length
    );
    document.getElementById('admin-stat-clarify').textContent = String(
      allRequests.filter((r) => r.status === 'needs_clarification').length
    );
    document.getElementById('admin-stat-done').textContent = String(
      allRequests.filter((r) => r.status === 'guidance_ready' || r.status === 'completed').length
    );
  }

  async function loadQueue(showLoading = true) {
    clearAlert(adminAlert);
    if (showLoading) {
      listContainer.innerHTML = '<p style="color: var(--text-secondary);">Loading requests...</p>';
    }

    const params = new URLSearchParams();
    if (statusFilter.value) params.set('status', statusFilter.value);
    if (searchInput.value.trim()) params.set('search', searchInput.value.trim());

    try {
      const [{ requests: filtered }, { requests: all }] = await Promise.all([
        api(`/api/admin/requests?${params.toString()}`),
        api('/api/admin/requests'),
      ]);

      updateStats(all);
      listContainer.innerHTML = '';

      if (filtered.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'empty-state';
        const h3 = document.createElement('h3');
        h3.textContent = 'No matching requests';
        const p = document.createElement('p');
        p.textContent = 'Student assignment requests will appear here once submitted.';
        empty.append(h3, p);
        listContainer.appendChild(empty);
        return;
      }

      for (const item of filtered) {
        listContainer.appendChild(createAdminCard(item));
      }
    } catch (err) {
      listContainer.innerHTML = '';
      showAlert(adminAlert, 'error', err.message);
    }
  }

  async function checkSession() {
    try {
      const { user } = await api('/api/auth/me');
      logoutBtn.classList.remove('hidden');
      adminBadge.textContent = user.name;

      if (user.role !== 'admin') {
        loginShell.classList.add('hidden');
        adminContent.classList.add('hidden');
        forbiddenShell.classList.remove('hidden');
        return;
      }

      loginShell.classList.add('hidden');
      forbiddenShell.classList.add('hidden');
      adminContent.classList.remove('hidden');
      await loadQueue();
    } catch {
      adminContent.classList.add('hidden');
      forbiddenShell.classList.add('hidden');
      loginShell.classList.remove('hidden');
    }
  }

  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearAlert(loginAlert);
    const submitBtn = document.getElementById('admin-login-submit');
    submitBtn.disabled = true;

    try {
      const email = document.getElementById('admin-email').value.trim();
      const password = document.getElementById('admin-password').value;
      const { user } = await api('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      if (user.role !== 'admin') {
        showAlert(loginAlert, 'error', 'This account is a student account, not an admin.');
        await checkSession();
        return;
      }

      await checkSession();
    } catch (err) {
      showAlert(loginAlert, 'error', err.message);
    } finally {
      submitBtn.disabled = false;
    }
  });

  async function signOut() {
    await api('/api/auth/logout', { method: 'POST' });
    window.location.reload();
  }

  logoutBtn.addEventListener('click', signOut);
  switchBtn.addEventListener('click', signOut);
  applyFiltersBtn.addEventListener('click', () => loadQueue());
  refreshBtn.addEventListener('click', () => loadQueue());
  statusFilter.addEventListener('change', () => loadQueue());

  checkSession();
})();

