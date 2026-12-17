import '@fontsource-variable/inter';
import './style.css';

// Footer year
document.getElementById('year').textContent = new Date().getFullYear();

// Mobile menu
const toggle = document.querySelector('.nav__toggle');
const links = document.getElementById('nav-links');
toggle.addEventListener('click', () => {
  const open = toggle.getAttribute('aria-expanded') === 'true';
  toggle.setAttribute('aria-expanded', String(!open));
  links.classList.toggle('is-open', !open);
});
links.addEventListener('click', (e) => {
  if (e.target.closest('a')) {
    toggle.setAttribute('aria-expanded', 'false');
    links.classList.remove('is-open');
  }
});

// Header shadow on scroll
const nav = document.querySelector('.nav');
const onScroll = () => nav.classList.toggle('is-scrolled', window.scrollY > 8);
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

// Reveal on scroll
const io = new IntersectionObserver(
  (entries) => entries.forEach((en) => {
    if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
  }),
  { threshold: 0.12 }
);
const reveal = (el) => { el.classList.add('reveal'); io.observe(el); };
document.querySelectorAll('.card, .steps li, .project, .pricing, .contact, .section__head').forEach(reveal);

// Plans (managed in /admin, served by /api/plans)
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const GROUPS = { restaurant: 'Restaurants, takeaways & food delivery', custom: 'Custom websites & apps' };
const planList = document.getElementById('plans-list');
const serviceSelect = document.querySelector('#contact-form select[name="service"]');

function planCard(p) {
  return `<article class="plan${p.highlighted ? ' plan--hl' : ''}">
    ${p.badge ? `<span class="plan__badge">${esc(p.badge)}</span>` : ''}
    <h3>${esc(p.name)}</h3>
    ${p.description ? `<p class="plan__desc">${esc(p.description)}</p>` : ''}
    <div class="plan__price"><strong>${esc(p.price)}</strong>${p.pricePeriod ? `<span>${esc(p.pricePeriod)}</span>` : ''}</div>
    ${p.priceNote ? `<p class="plan__note">${esc(p.priceNote)}</p>` : ''}
    ${p.features?.length ? `<ul class="ticks ticks--col ticks--sm">${p.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
    <a class="btn${p.highlighted ? '' : ' btn--ghost'}" href="#contact" data-plan="${esc(p.name)}">${esc(p.ctaLabel || 'Get started')}</a>
  </article>`;
}

async function loadPlans() {
  try {
    const res = await fetch('/api/plans', { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(res.status);
    const plans = await res.json();
    if (!plans.length) throw new Error('empty');
    const html = Object.entries(GROUPS).map(([key, label]) => {
      const items = plans.filter((p) => p.category === key);
      return items.length ? `<h3 class="plans__group">${esc(label)}</h3>${items.map(planCard).join('')}` : '';
    }).join('');
    planList.innerHTML = html;
    planList.querySelectorAll('.plan').forEach(reveal);
    // Offer each plan in the contact form
    [...plans].reverse().forEach((p) => {
      const o = document.createElement('option');
      o.textContent = p.name;
      serviceSelect.insertBefore(o, serviceSelect.firstChild);
    });
  } catch {
    planList.innerHTML = '<p class="plans__loading">Plans are being updated. <a href="#contact">Get in touch</a> for prices.</p>';
  }
}
planList.addEventListener('click', (e) => {
  const a = e.target.closest('[data-plan]');
  if (a) serviceSelect.value = a.dataset.plan;
});
loadPlans();

// Contact form
// There is no server-side handler yet, so this opens the visitor's email app
// with the enquiry pre-filled. Swap for a real endpoint (e.g. Formspree or a
// small API) when one is set up.
const CONTACT_EMAIL = 'xtrio.co.uk@gmail.com';
const form = document.getElementById('contact-form');
const note = form.querySelector('.form__note');
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  if (!data.name.trim() || !data.message.trim() || !form.email.checkValidity() || !data.email.trim()) {
    note.textContent = 'Please add your name, a valid email and a message.';
    note.classList.add('is-error');
    return;
  }
  note.classList.remove('is-error');
  const subject = `Website enquiry: ${data.service}${data.business ? ` (${data.business})` : ''}`;
  const lines = [`Name: ${data.name}`];
  if (data.business) lines.push(`Business: ${data.business}`);
  lines.push(`Email: ${data.email}`);
  if (data.phone) lines.push(`Phone: ${data.phone}`);
  lines.push(`Service: ${data.service}`, '', data.message);
  const body = lines.join('\n');
  window.location.href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  note.textContent = `Your email app should open now. If it doesn't, email us at ${CONTACT_EMAIL}.`;
});
