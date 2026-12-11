/* ==========================================================================
   AssignmentWala (AW) — Open Study Chat Controller (30s Cooldown)
   ========================================================================== */

(function initOpenChat() {
  const { api, showAlert, clearAlert, formatDate } = window.AW;

  const chatFeed = document.getElementById('chat-feed');
  const chatForm = document.getElementById('chat-form');
  const chatAlert = document.getElementById('chat-alert');
  const nameField = document.getElementById('chat-name-field');
  const authorInput = document.getElementById('chat-author-name');
  const topicSelect = document.getElementById('chat-topic');
  const messageInput = document.getElementById('chat-message');
  const charCount = document.getElementById('chat-char-count');
  const submitBtn = document.getElementById('chat-submit-btn');
  const refreshBtn = document.getElementById('chat-refresh-btn');
  const cooldownPill = document.getElementById('chat-cooldown-pill');
  const identityNote = document.getElementById('chat-identity-note');

  if (!chatFeed || !chatForm) return;

  let currentUser = null;
  let cooldownRemaining = 0;
  let cooldownTimer = null;

  function updateCooldownUI() {
    if (cooldownRemaining > 0) {
      submitBtn.disabled = true;
      submitBtn.textContent = `Wait ${cooldownRemaining}s...`;
      cooldownPill.className = 'badge badge-in_review';
      cooldownPill.textContent = `Cooldown: ${cooldownRemaining}s`;
    } else {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Send Message';
      cooldownPill.className = 'badge badge-guidance_ready';
      cooldownPill.textContent = 'Ready (30s cooldown per send)';
    }
  }

  function startCooldown(seconds) {
    if (seconds <= 0) {
      cooldownRemaining = 0;
      if (cooldownTimer) {
        clearInterval(cooldownTimer);
        cooldownTimer = null;
      }
      updateCooldownUI();
      return;
    }

    cooldownRemaining = Math.max(cooldownRemaining, seconds);
    updateCooldownUI();

    if (cooldownTimer) clearInterval(cooldownTimer);
    cooldownTimer = setInterval(() => {
      cooldownRemaining = Math.max(0, cooldownRemaining - 1);
      updateCooldownUI();
      if (cooldownRemaining === 0) {
        clearInterval(cooldownTimer);
        cooldownTimer = null;
      }
    }, 1000);
  }

  function renderMessages(messages) {
    const wasAtBottom =
      chatFeed.scrollHeight - chatFeed.scrollTop - chatFeed.clientHeight < 40;

    chatFeed.innerHTML = '';

    if (messages.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      const h3 = document.createElement('h3');
      h3.textContent = 'No messages yet';
      const p = document.createElement('p');
      p.textContent = 'Start the conversation by asking a study question or sharing a concept tip.';
      empty.append(h3, p);
      chatFeed.appendChild(empty);
      return;
    }

    for (const item of messages) {
      const bubble = document.createElement('article');
      bubble.className = 'chat-message';

      const head = document.createElement('div');
      head.className = 'chat-message-head';

      const left = document.createElement('div');
      left.style.display = 'flex';
      left.style.flexWrap = 'wrap';
      left.style.alignItems = 'center';
      left.style.gap = '8px';

      const author = document.createElement('strong');
      author.textContent = item.authorName;

      const roleBadge = document.createElement('span');
      const roleLabel =
        item.authorRole === 'admin'
          ? 'Mentor'
          : item.authorRole === 'student'
            ? 'Student'
            : 'Guest';
      roleBadge.className =
        item.authorRole === 'admin'
          ? 'badge badge-guidance_ready'
          : item.authorRole === 'student'
            ? 'badge badge-submitted'
            : 'badge badge-in_review';
      roleBadge.textContent = roleLabel;

      const topicBadge = document.createElement('span');
      topicBadge.className = 'chat-topic-tag';
      topicBadge.textContent = item.topic;

      left.append(author, roleBadge, topicBadge);

      const right = document.createElement('div');
      right.style.display = 'flex';
      right.style.alignItems = 'center';
      right.style.gap = '8px';

      const time = document.createElement('span');
      time.className = 'chat-time';
      time.textContent = formatDate(item.createdAt);
      right.appendChild(time);

      if (currentUser && currentUser.role === 'admin') {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-ghost btn-sm';
        delBtn.textContent = 'Remove';
        delBtn.addEventListener('click', async () => {
          delBtn.disabled = true;
          try {
            await api(`/api/chat/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
            await loadChat();
          } catch (err) {
            showAlert(chatAlert, 'error', err.message);
            delBtn.disabled = false;
          }
        });
        right.appendChild(delBtn);
      }

      head.append(left, right);

      const text = document.createElement('p');
      text.className = 'chat-message-body';
      text.textContent = item.message;

      bubble.append(head, text);
      chatFeed.appendChild(bubble);
    }

    if (wasAtBottom) {
      chatFeed.scrollTop = chatFeed.scrollHeight;
    }
  }

  async function loadChat() {
    try {
      const data = await api('/api/chat');
      currentUser = data.viewer || null;

      if (currentUser) {
        nameField.classList.add('hidden');
        authorInput.required = false;
        identityNote.textContent = `Signed in as ${currentUser.name} (${currentUser.role === 'admin' ? 'Mentor' : 'Student'}). 30-second cooldown applies between sends.`;
      } else {
        nameField.classList.remove('hidden');
        authorInput.required = true;
      }

      if (data.retryAfterSeconds > 0) {
        startCooldown(data.retryAfterSeconds);
      } else {
        updateCooldownUI();
      }

      renderMessages(data.messages || []);
    } catch (err) {
      showAlert(chatAlert, 'error', err.message);
    }
  }

  messageInput.addEventListener('input', () => {
    charCount.textContent = `${messageInput.value.length} / 500 characters`;
  });

  refreshBtn.addEventListener('click', loadChat);

  chatForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearAlert(chatAlert);

    if (cooldownRemaining > 0) {
      showAlert(chatAlert, 'error', `Please wait ${cooldownRemaining}s before sending another message.`);
      return;
    }

    submitBtn.disabled = true;

    try {
      const payload = {
        topic: topicSelect.value,
        message: messageInput.value.trim(),
      };
      if (!currentUser) {
        payload.authorName = authorInput.value.trim();
      }

      const result = await api('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      messageInput.value = '';
      charCount.textContent = '0 / 500 characters';
      showAlert(chatAlert, 'success', 'Message sent! 30-second cooldown started.');
      startCooldown(result.cooldownSeconds || 30);
      await loadChat();
    } catch (err) {
      showAlert(chatAlert, 'error', err.message);
      const match = /wait (\d+) seconds/i.exec(err.message);
      if (match) {
        startCooldown(Number(match[1]));
      } else {
        updateCooldownUI();
      }
    }
  });

  loadChat();

  setInterval(() => {
    if (!document.hidden) {
      loadChat();
    }
  }, 5000);
})();

