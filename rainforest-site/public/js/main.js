document.addEventListener('DOMContentLoaded', () => {
  // ---- Mobile nav toggle ----
  const toggle = document.getElementById('nav-toggle');
  const nav = document.getElementById('main-nav');

  if (toggle && nav) {
    toggle.addEventListener('click', () => {
      const open = nav.classList.toggle('open');
      toggle.setAttribute('aria-expanded', String(open));
    });

    nav.addEventListener('click', (e) => {
      if (e.target.tagName === 'A' || e.target.tagName === 'BUTTON') {
        nav.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
      }
    });
  }

  // ---- Composer character count ----
  const input = document.getElementById('composer-input');
  const count = document.getElementById('composer-count');
  if (input && count) {
    const LIMIT = 280;
    const update = () => {
      const remaining = LIMIT - input.value.length;
      count.textContent = remaining;
      count.classList.toggle('low', remaining <= 20 && remaining >= 0);
      count.classList.toggle('over', remaining < 0);
    };
    input.addEventListener('input', update);
    update();
  }

  // ---- Like buttons: toggle without a full page reload ----
  document.querySelectorAll('.like-form').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('.like-btn');
      const countEl = form.querySelector('.like-count');
      if (!btn || !countEl) return form.submit(); // fallback if markup is unexpected

      try {
        const res = await fetch(form.action, {
          method: 'POST',
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) throw new Error('like request failed');
        const data = await res.json();

        btn.classList.toggle('liked', data.liked);
        btn.setAttribute('aria-pressed', String(data.liked));
        countEl.textContent = data.count;

        const icon = btn.querySelector('.like-icon');
        if (icon) icon.setAttribute('fill', data.liked ? 'currentColor' : 'none');
      } catch (err) {
        // Network hiccup or JS issue — fall back to a normal form submit
        form.submit();
      }
    });
  });
});
