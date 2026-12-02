{
  // Header border once the page scrolls
  const top = document.querySelector('.top');
  const onScroll = () => top.classList.toggle('scrolled', window.scrollY > 8);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Mobile menu
  const btn = document.querySelector('.menu-btn');
  const menu = document.getElementById('mobile-menu');
  btn.addEventListener('click', () => {
    const open = menu.hidden;
    menu.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  });
  menu.addEventListener('click', (e) => {
    if (e.target.closest('a')) {
      menu.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
    }
  });

  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Hero: a fresh password types itself every few seconds, digits and symbols coloured like the app.
  const gen = document.getElementById('gen-text');
  const SETS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?';
  const rand = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
  const fresh = () => Array.from({ length: 20 }, () => SETS[rand(SETS.length)]).join('');
  const paint = (s) => {
    gen.textContent = '';
    for (const c of s) {
      const span = document.createElement('span');
      if (/\d/.test(c)) span.className = 'd';
      else if (/[^A-Za-z0-9]/.test(c)) span.className = 's';
      span.textContent = c;
      gen.appendChild(span);
    }
  };
  paint(gen.textContent);
  if (!still) {
    setInterval(() => {
      const target = fresh();
      let i = 0;
      const t = setInterval(() => {
        i++;
        paint(target.slice(0, i) + Array.from({ length: 20 - i }, () => SETS[rand(SETS.length)]).join(''));
        if (i >= 20) clearInterval(t);
      }, 35);
    }, 4000);
  }

  // Hero: a pretend two-factor code with a real 30-second countdown ring.
  const code = document.getElementById('otp-code');
  const ring = document.querySelector('.otp-left');
  const C = 100.5;
  const tick = () => {
    const s = Math.floor(Date.now() / 1000);
    const left = 30 - (s % 30);
    ring.style.strokeDashoffset = String(C * (1 - left / 30));
    ring.style.stroke = left <= 5 ? '#ffb547' : '';
    if (left === 30 || !code.dataset.set) {
      const n = String(100000 + rand(900000));
      code.textContent = n.slice(0, 3) + ' ' + n.slice(3);
      code.dataset.set = '1';
    }
  };
  tick();
  setInterval(tick, 1000);

  // Contact form: saved to PassKey Vault's own Firestore collection (create-only), same setup as Ledgerly.
  const form = document.getElementById('contact-form');
  const status = form && form.querySelector('.form-status');
  const ENDPOINT =
    'https://firestore.googleapis.com/v1/projects/ledgerly-f2170/databases/(default)/documents/passkeyvault_feedback?key=AIzaSyDBpxfpda1K1t5fxB1y5S0a67LjSRuMr10';
  const say = (text, kind) => {
    status.textContent = text;
    status.dataset.kind = kind || '';
  };
  form && form.addEventListener('input', () => status.dataset.kind === 'ok' && say(''));
  form &&
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(form);
      const message = String(f.get('message') || '').trim();
      const email = String(f.get('email') || '').trim();
      if (f.get('website')) return say('Thanks, your message was sent.', 'ok'); // bot
      if (!message) {
        form.message.focus();
        return say('Write a message before sending.', 'error');
      }
      if (email && !form.email.checkValidity()) {
        form.email.focus();
        return say('Check the email address, or leave it empty.', 'error');
      }
      const button = form.querySelector('button[type=submit]');
      button.disabled = true;
      say('Sending…');
      const str = (v) => ({ stringValue: v });
      try {
        const res = await fetch(ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fields: {
              kind: str(String(f.get('kind') || 'feedback')),
              name: str(String(f.get('name') || '').trim().slice(0, 100)),
              email: str(email.slice(0, 200)),
              message: str(message.slice(0, 2000)),
              source: str('website'),
              createdAt: { timestampValue: new Date().toISOString() },
            },
          }),
        });
        if (!res.ok) throw new Error(String(res.status));
        form.reset();
        say(email ? 'Thanks, your message was sent. We’ll reply by email.' : 'Thanks, your message was sent.', 'ok');
      } catch {
        say('Your message wasn’t sent. Check your connection and try again.', 'error');
      } finally {
        button.disabled = false;
      }
    });
}
