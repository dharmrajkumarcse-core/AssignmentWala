/* ==========================================================================
   AssignmentWala (AW) — CodeTantra/HackerRank-Style Coding Lab Controller
   ========================================================================== */

(function initCodingLab() {
  const { api, showAlert, clearAlert } = window.AW;

  const problemListEl = document.getElementById('problem-list');
  const titleEl = document.getElementById('problem-title');
  const metaEl = document.getElementById('problem-meta');
  const diffEl = document.getElementById('problem-difficulty');
  const statementEl = document.getElementById('problem-statement');
  const constraintsEl = document.getElementById('problem-constraints');
  const hintEl = document.getElementById('problem-hint');
  const langSelect = document.getElementById('lab-language');
  const editorEl = document.getElementById('lab-editor');
  const resetBtn = document.getElementById('lab-reset-btn');
  const runSampleBtn = document.getElementById('run-sample-btn');
  const submitAllBtn = document.getElementById('submit-all-btn');
  const askMentorBtn = document.getElementById('ask-mentor-btn');
  const resultsEl = document.getElementById('lab-results');
  const labAlert = document.getElementById('lab-alert');
  const userStatusEl = document.getElementById('practice-user-status');

  if (!problemListEl || !editorEl) return;

  let problems = [];
  let attemptsByProblem = new Map();
  let currentProblem = null;
  let currentUser = null;

  function renderProblemList() {
    problemListEl.innerHTML = '';
    for (const p of problems) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'problem-item';
      if (currentProblem && currentProblem.id === p.id) {
        btn.classList.add('is-active');
      }

      const name = document.createElement('div');
      name.className = 'problem-item-title';
      name.textContent = p.title;

      const sub = document.createElement('div');
      sub.className = 'problem-item-sub';
      const attempt = attemptsByProblem.get(p.id);
      const statusText = attempt
        ? attempt.solved
          ? 'Solved'
          : `${attempt.passedCount}/${attempt.totalCount} passed`
        : p.difficulty;
      sub.textContent = `${p.subject.split('(')[0].trim()} · ${statusText}`;

      btn.append(name, sub);
      btn.addEventListener('click', () => selectProblem(p.id));
      problemListEl.appendChild(btn);
    }
  }

  function loadEditorStarter() {
    if (!currentProblem) return;
    const lang = langSelect.value;
    const saved = attemptsByProblem.get(currentProblem.id);
    if (saved && saved.language === lang && saved.code) {
      editorEl.value = saved.code;
    } else {
      editorEl.value = currentProblem.starterCode[lang] || '';
    }
  }

  function selectProblem(problemId) {
    const found = problems.find((p) => p.id === problemId) || problems[0];
    if (!found) return;
    currentProblem = found;

    clearAlert(labAlert);
    resultsEl.classList.add('hidden');
    resultsEl.innerHTML = '';

    titleEl.textContent = found.title;
    metaEl.textContent = `${found.subject} · Est. ${found.estimatedMinutes} min`;
    diffEl.textContent = found.difficulty;
    diffEl.className =
      found.difficulty === 'Medium' ? 'badge badge-in_review' : 'badge badge-guidance_ready';

    statementEl.textContent = found.statement;
    constraintsEl.innerHTML = '';
    for (const c of found.constraints) {
      const li = document.createElement('li');
      const marker = document.createElement('span');
      marker.className = 'marker';
      marker.textContent = '•';
      const text = document.createElement('span');
      text.textContent = c;
      li.append(marker, text);
      constraintsEl.appendChild(li);
    }

    hintEl.textContent = found.approachHint;
    loadEditorStarter();
    renderProblemList();
  }

  function runInWorker(code, functionName, tests) {
    return new Promise((resolve) => {
      const worker = new Worker('/practice-worker.js');
      const timer = setTimeout(() => {
        worker.terminate();
        resolve({
          ok: false,
          error: 'Time Limit Exceeded (2s). Check for an infinite loop in your code.',
        });
      }, 2000);

      worker.onmessage = (event) => {
        clearTimeout(timer);
        worker.terminate();
        resolve(event.data);
      };

      worker.onerror = (err) => {
        clearTimeout(timer);
        worker.terminate();
        resolve({ ok: false, error: err.message || 'Worker execution failed.' });
      };

      worker.postMessage({ code, functionName, tests });
    });
  }

  function renderTestResults(outcome, isFullSubmit) {
    resultsEl.innerHTML = '';
    resultsEl.classList.remove('hidden');

    if (!outcome.ok) {
      const errDiv = document.createElement('div');
      errDiv.className = 'alert alert-error';
      errDiv.textContent = outcome.error;
      resultsEl.appendChild(errDiv);
      return;
    }

    const passed = outcome.results.filter((r) => r.passed).length;
    const total = outcome.results.length;

    const summary = document.createElement('div');
    summary.className = passed === total ? 'alert alert-success' : 'alert alert-info';
    summary.textContent = `${isFullSubmit ? 'Submission' : 'Sample Run'}: ${passed} / ${total} test cases passed.`;
    resultsEl.appendChild(summary);

    const grid = document.createElement('div');
    grid.className = 'request-list';
    for (const r of outcome.results) {
      const row = document.createElement('div');
      row.className = 'card-subtle';

      const head = document.createElement('div');
      head.className = 'request-card-head';

      const lbl = document.createElement('strong');
      lbl.textContent = `Test #${r.index}: ${r.label}`;

      const badge = document.createElement('span');
      badge.className = r.passed ? 'badge badge-guidance_ready' : 'badge badge-needs_clarification';
      badge.textContent = r.passed ? `Passed (${r.durationMs}ms)` : 'Failed';

      head.append(lbl, badge);
      row.appendChild(head);

      if (!r.hidden || !r.passed) {
        const detail = document.createElement('div');
        detail.className = 'request-meta';
        detail.style.marginTop = '6px';
        detail.textContent = `Expected: ${r.expected} | Actual: ${r.actual}`;
        row.appendChild(detail);
      }

      grid.appendChild(row);
    }

    resultsEl.appendChild(grid);

    if (outcome.logs && outcome.logs.length > 0) {
      const logBox = document.createElement('div');
      logBox.className = 'guidance-box';
      logBox.style.marginTop = '12px';
      const title = document.createElement('strong');
      title.textContent = 'Console Output';
      const content = document.createTextNode(outcome.logs.join('\n'));
      logBox.append(title, content);
      resultsEl.appendChild(logBox);
    }
  }

  async function executeTests(includeHidden) {
    if (!currentProblem) return;
    clearAlert(labAlert);

    const lang = langSelect.value;
    if (lang !== 'javascript') {
      showAlert(
        labAlert,
        'info',
        'Live automated test execution runs in-browser for JavaScript. For Python or C++, use "Ask Mentor to Review Code" to submit your solution for human feedback.'
      );
      return;
    }

    runSampleBtn.disabled = true;
    submitAllBtn.disabled = true;

    const tests = includeHidden
      ? [
          ...currentProblem.sampleTests.map((t) => ({ ...t, hidden: false })),
          ...currentProblem.hiddenTests.map((t) => ({ ...t, hidden: true })),
        ]
      : currentProblem.sampleTests.map((t) => ({ ...t, hidden: false }));

    const outcome = await runInWorker(editorEl.value, currentProblem.functionName, tests);
    renderTestResults(outcome, includeHidden);

    if (includeHidden && outcome.ok && currentUser) {
      const passedCount = outcome.results.filter((r) => r.passed).length;
      const totalCount = outcome.results.length;
      try {
        const { attempt } = await api('/api/practice/attempts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            problemId: currentProblem.id,
            language: lang,
            code: editorEl.value,
            passedCount,
            totalCount,
          }),
        });
        attemptsByProblem.set(currentProblem.id, attempt);
        renderProblemList();
      } catch (err) {
        showAlert(labAlert, 'error', err.message);
      }
    }

    runSampleBtn.disabled = false;
    submitAllBtn.disabled = false;
  }

  // Tab indentation in code editor
  editorEl.addEventListener('keydown', (event) => {
    if (event.key === 'Tab') {
      event.preventDefault();
      const start = editorEl.selectionStart;
      const end = editorEl.selectionEnd;
      editorEl.value =
        editorEl.value.slice(0, start) + '  ' + editorEl.value.slice(end);
      editorEl.selectionStart = editorEl.selectionEnd = start + 2;
    }
  });

  langSelect.addEventListener('change', () => {
    clearAlert(labAlert);
    loadEditorStarter();
  });

  resetBtn.addEventListener('click', () => {
    if (!currentProblem) return;
    editorEl.value = currentProblem.starterCode[langSelect.value] || '';
    clearAlert(labAlert);
  });

  runSampleBtn.addEventListener('click', () => executeTests(false));
  submitAllBtn.addEventListener('click', () => executeTests(true));

  askMentorBtn.addEventListener('click', () => {
    if (!currentProblem) return;
    const params = new URLSearchParams({
      title: `Coding Lab Review: ${currentProblem.title}`,
      subject: currentProblem.subject,
      educationLevel: 'btech',
      instructions: `Language: ${langSelect.value}\nProblem: ${currentProblem.title}\n\nMy current code:\n${editorEl.value}\n\nWhat concept or edge case should I improve?`,
    });
    window.location.href = `/dashboard.html?${params.toString()}`;
  });

  async function init() {
    try {
      const [{ problems: list }, meResult] = await Promise.all([
        api('/api/practice/problems'),
        api('/api/auth/me').catch(() => null),
      ]);

      problems = list;
      if (meResult && meResult.user) {
        currentUser = meResult.user;
        userStatusEl.textContent = `Signed in as ${currentUser.name} — progress saves automatically on Submit.`;
        const { attempts } = await api('/api/practice/attempts').catch(() => ({ attempts: [] }));
        for (const a of attempts) {
          attemptsByProblem.set(a.problemId, a);
        }
      } else {
        userStatusEl.textContent = 'Guest mode: test runner works live! Sign in to save solved progress.';
      }

      if (problems.length > 0) {
        selectProblem(problems[0].id);
      }
    } catch (err) {
      showAlert(labAlert, 'error', err.message);
    }
  }

  init();
})();

