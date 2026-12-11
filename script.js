/* ==========================================================================
   AssignmentWala (AW) — Shared UI Helpers & Navigation Script
   ========================================================================== */

(function initAWShared() {
  const navToggle = document.querySelector('.nav-toggle');
  const navMenu = document.querySelector('.nav-menu');

  if (navToggle && navMenu) {
    navToggle.addEventListener('click', () => {
      const isOpen = navMenu.classList.toggle('is-open');
      navToggle.setAttribute('aria-expanded', String(isOpen));
    });

    navMenu.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        if (window.innerWidth < 860 && navMenu.classList.contains('is-open')) {
          navMenu.classList.remove('is-open');
          navToggle.setAttribute('aria-expanded', 'false');
        }
      });
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && navMenu.classList.contains('is-open')) {
        navMenu.classList.remove('is-open');
        navToggle.setAttribute('aria-expanded', 'false');
        navToggle.focus();
      }
    });
  }

  window.AW = {
    async api(url, options = {}) {
      const response = await fetch(url, {
        credentials: 'same-origin',
        ...options,
      });

      const contentType = response.headers.get('content-type') || '';
      const payload = contentType.includes('application/json')
        ? await response.json()
        : { error: await response.text() };

      if (!response.ok) {
        const message = payload && payload.error ? payload.error : `Request failed (${response.status})`;
        const err = new Error(message);
        err.status = response.status;
        throw err;
      }

      return payload;
    },

    showAlert(container, type, message) {
      if (!container) return;
      container.className = `alert alert-${type}`;
      container.textContent = message;
      container.classList.remove('hidden');
    },

    clearAlert(container) {
      if (!container) return;
      container.textContent = '';
      container.classList.add('hidden');
    },

    formatStatusLabel(status) {
      const labels = {
        submitted: 'Submitted',
        in_review: 'In Review',
        needs_clarification: 'Needs Clarification',
        guidance_ready: 'Guidance Ready',
        completed: 'Completed',
      };
      return labels[status] || status;
    },

    formatDate(isoString) {
      if (!isoString) return 'Not set';
      const date = new Date(isoString);
      if (Number.isNaN(date.getTime())) return isoString;
      return date.toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
    },
  };
})();

