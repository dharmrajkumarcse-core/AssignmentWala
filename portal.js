/* ==========================================================================
   AssignmentWala (AW) — Student Auth & Dashboard Controller
   ========================================================================== */

(function initStudentPortal() {
  const { api, showAlert, clearAlert, formatStatusLabel, formatDate } = window.AW;

  // --------------------------------------------------------------------------
  // Auth Page (auth.html)
  // --------------------------------------------------------------------------
  const loginForm = document.getElementById('panel-login');
  const signupForm = document.getElementById('panel-signup');
  const tabLogin = document.getElementById('tab-login');
  const tabSignup = document.getElementById('tab-signup');
  const authAlert = document.getElementById('auth-alert');

  if (loginForm && signupForm && tabLogin && tabSignup) {
    function switchMode(mode) {
      clearAlert(authAlert);
      const isSignup = mode === 'signup';
      tabLogin.setAttribute('aria-selected', String(!isSignup));
      tabSignup.setAttribute('aria-selected', String(isSignup));
      loginForm.classList.toggle('hidden', isSignup);
      signupForm.classList.toggle('hidden', !isSignup);
    }

    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'signup') {
      switchMode('signup');
    }

    tabLogin.addEventListener('click', () => switchMode('login'));
    tabSignup.addEventListener('click', () => switchMode('signup'));

    api('/api/auth/me')
      .then(({ user }) => {
        window.location.href = user.role === 'admin' ? '/admin.html' : '/dashboard.html';
      })
      .catch(() => {});

    loginForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearAlert(authAlert);
      const submitBtn = document.getElementById('login-submit');
      submitBtn.disabled = true;

      try {
        const email = document.getElementById('login-email').value.trim();
        const password = document.getElementById('login-password').value;
        const { user } = await api('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });

        showAlert(authAlert, 'success', 'Signed in! Redirecting...');
        window.location.href = user.role === 'admin' ? '/admin.html' : '/dashboard.html';
      } catch (err) {
        showAlert(authAlert, 'error', err.message);
      } finally {
        submitBtn.disabled = false;
      }
    });

    signupForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearAlert(authAlert);
      const submitBtn = document.getElementById('signup-submit');
      submitBtn.disabled = true;

      try {
        const name = document.getElementById('signup-name').value.trim();
        const email = document.getElementById('signup-email').value.trim();
        const educationLevel = document.getElementById('signup-level').value;
        const password = document.getElementById('signup-password').value;

        await api('/api/auth/signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, email, educationLevel, password }),
        });

        showAlert(authAlert, 'success', 'Account created! Opening your dashboard...');
        window.location.href = '/dashboard.html';
      } catch (err) {
        showAlert(authAlert, 'error', err.message);
      } finally {
        submitBtn.disabled = false;
      }
    });
  }

  // --------------------------------------------------------------------------
  // Student Dashboard (dashboard.html)
  // --------------------------------------------------------------------------
  const dashboardContent = document.getElementById('dashboard-content');
  const dashboardGate = document.getElementById('dashboard-gate');

  if (dashboardContent && dashboardGate) {
    const studentBadge = document.getElementById('student-badge');
    const logoutBtn = document.getElementById('logout-btn');
    const requestForm = document.getElementById('request-form');
    const requestAlert = document.getElementById('request-alert');
    const requestsList = document.getElementById('requests-list');
    const refreshBtn = document.getElementById('refresh-requests-btn');
    const deadlineInput = document.getElementById('req-deadline');
    const levelSelect = document.getElementById('req-level');

    if (deadlineInput) {
      const soon = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
      const localIso = new Date(soon.getTime() - soon.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16);
      deadlineInput.value = localIso;
    }

    // Support handoff from Coding Lab ("Ask Mentor to Review Code")
    const prefillParams = new URLSearchParams(window.location.search);
    if (prefillParams.get('title')) {
      document.getElementById('req-title').value = prefillParams.get('title');
    }
    if (prefillParams.get('subject')) {
      document.getElementById('req-subject').value = prefillParams.get('subject');
    }
    if (prefillParams.get('instructions')) {
      document.getElementById('req-instructions').value = prefillParams.get('instructions');
    }

    function createRequestCard(item) {
      const card = document.createElement('article');
      card.className = 'request-card';

      const head = document.createElement('div');
      head.className = 'request-card-head';

      const title = document.createElement('div');
      title.className = 'request-title';
      title.textContent = item.title;

      const badge = document.createElement('span');
      badge.className = `badge badge-${item.status}`;
      badge.textContent = formatStatusLabel(item.status);

      head.append(title, badge);

      const meta = document.createElement('div');
      meta.className = 'request-meta';
      const metaItems = [
        `Subject: ${item.subject}`,
        `Level: ${item.educationLevel.replace(/_/g, ' ')}`,
        `Deadline: ${formatDate(item.deadline)}`,
      ];
      for (const text of metaItems) {
        const span = document.createElement('span');
        span.textContent = text;
        meta.appendChild(span);
      }

      const instructions = document.createElement('p');
      instructions.style.margin = '0';
      instructions.style.color = 'var(--text-secondary)';
      instructions.style.fontSize = '0.93rem';
      instructions.textContent = item.instructions;

      card.append(head, meta, instructions);

      if (item.attachment) {
        const fileRow = document.createElement('div');
        const link = document.createElement('a');
        link.href = item.attachment.downloadUrl;
        link.className = 'btn btn-ghost btn-sm';
        link.textContent = `Download Attachment (${item.attachment.originalName})`;
        fileRow.appendChild(link);
        card.appendChild(fileRow);
      }

      if (item.studyOutline) {
        const details = document.createElement('details');
        details.className = 'faq-item';
        const summary = document.createElement('summary');
        summary.textContent = 'Educational Study Outline';
        const body = document.createElement('div');
        body.className = 'faq-body';
        body.style.whiteSpace = 'pre-line';
        body.textContent = item.studyOutline;
        details.append(summary, body);
        card.appendChild(details);
      }

      if (item.mentorNotes) {
        const guidance = document.createElement('div');
        guidance.className = 'guidance-box';
        const heading = document.createElement('strong');
        heading.textContent = item.reviewedBy
          ? `Mentor Guidance (${item.reviewedBy})`
          : 'Mentor Guidance';
        const notesText = document.createTextNode(item.mentorNotes);
        guidance.append(heading, notesText);
        card.appendChild(guidance);
      }

      return card;
    }

    function renderRequests(requests) {
      document.getElementById('stat-total').textContent = String(requests.length);
      document.getElementById('stat-pending').textContent = String(
        requests.filter((r) => r.status === 'submitted' || r.status === 'in_review').length
      );
      document.getElementById('stat-ready').textContent = String(
        requests.filter((r) => r.status === 'guidance_ready' || r.status === 'completed').length
      );

      requestsList.innerHTML = '';
      if (requests.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'empty-state';
        const h3 = document.createElement('h3');
        h3.textContent = 'No assignment requests yet';
        const p = document.createElement('p');
        p.textContent = 'Use the form on this page to submit your first topic or question.';
        empty.append(h3, p);
        requestsList.appendChild(empty);
        return;
      }

      for (const item of requests) {
        requestsList.appendChild(createRequestCard(item));
      }
    }

    async function loadRequests() {
      requestsList.innerHTML = '<p style="color: var(--text-secondary);">Loading requests...</p>';
      try {
        const { requests } = await api('/api/requests');
        renderRequests(requests);
      } catch (err) {
        requestsList.innerHTML = '';
        const errBox = document.createElement('div');
        errBox.className = 'alert alert-error';
        errBox.textContent = err.message;
        requestsList.appendChild(errBox);
      }
    }

    api('/api/auth/me')
      .then(({ user }) => {
        if (user.role === 'admin') {
          window.location.href = '/admin.html';
          return;
        }
        dashboardGate.classList.add('hidden');
        dashboardContent.classList.remove('hidden');
        logoutBtn.classList.remove('hidden');
        studentBadge.textContent = `${user.name}`;
        if (prefillParams.get('educationLevel') && levelSelect) {
          levelSelect.value = prefillParams.get('educationLevel');
        } else if (user.educationLevel && levelSelect) {
          levelSelect.value = user.educationLevel;
        }
        loadRequests();
      })
      .catch(() => {
        dashboardContent.classList.add('hidden');
        dashboardGate.classList.remove('hidden');
      });

    logoutBtn.addEventListener('click', async () => {
      await api('/api/auth/logout', { method: 'POST' });
      window.location.href = '/auth.html';
    });

    refreshBtn.addEventListener('click', loadRequests);

    requestForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearAlert(requestAlert);

      const integrityChecked = document.getElementById('req-integrity').checked;
      if (!integrityChecked) {
        showAlert(requestAlert, 'error', 'Please confirm the educational guidance agreement before submitting.');
        return;
      }

      const submitBtn = document.getElementById('request-submit');
      submitBtn.disabled = true;

      try {
        const formData = new FormData();
        formData.append('title', document.getElementById('req-title').value.trim());
        formData.append('subject', document.getElementById('req-subject').value.trim());
        formData.append('educationLevel', levelSelect.value);
        formData.append('deadline', new Date(deadlineInput.value).toISOString());
        formData.append('instructions', document.getElementById('req-instructions').value.trim());

        const fileInput = document.getElementById('req-file');
        if (fileInput.files && fileInput.files[0]) {
          formData.append('attachment', fileInput.files[0]);
        }

        await api('/api/requests', {
          method: 'POST',
          body: formData,
        });

        requestForm.reset();
        if (deadlineInput) {
          const soon = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
          deadlineInput.value = new Date(soon.getTime() - soon.getTimezoneOffset() * 60000)
            .toISOString()
            .slice(0, 16);
        }
        showAlert(
          requestAlert,
          'success',
          'Request submitted! Your initial study outline is ready below while a mentor reviews it.'
        );
        await loadRequests();
      } catch (err) {
        showAlert(requestAlert, 'error', err.message);
      } finally {
        submitBtn.disabled = false;
      }
    });
  }
})();

