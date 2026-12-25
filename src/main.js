import '@fontsource-variable/outfit';
import '@fontsource-variable/figtree';
import './style.css';
import { animateLogo } from './logo.js';

animateLogo(document.querySelector('.nav .brand'));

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
document.querySelectorAll('.card, .steps li, .project, .feature, .compare, .calc, .why article, .faq__list, .contact, .section__head').forEach(reveal);

// Delivery app commission calculator
const calcSales = document.getElementById('calc-sales');
const calcRate = document.getElementById('calc-rate');
const gbp = (n) => `£${Math.round(n).toLocaleString('en-GB')}`;
function drawCalc() {
  const sales = Number(calcSales.value); const rate = Number(calcRate.value);
  document.getElementById('calc-out').textContent = gbp(sales);
  document.getElementById('calc-month').textContent = gbp(sales * rate);
  document.getElementById('calc-year').textContent = gbp(sales * rate * 12);
  calcSales.style.setProperty('--p', `${((sales - calcSales.min) / (calcSales.max - calcSales.min)) * 100}%`);
}
calcSales.addEventListener('input', drawCalc); calcRate.addEventListener('change', drawCalc); drawCalc();

// Plans (managed in /admin, served by /api/plans)
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const planList = document.getElementById('plans-list');
const packageSelect = document.getElementById('quote-package');
const quoteForm = document.getElementById('quote-form');
let activeTab = 'restaurant';
let allPlans = [];

function planCard(p) {
  // Prices stay private unless the plan is set to show them in /admin, so every client gets a tailored quote.
  const price = p.showPrice && p.price
    ? `<div class="plan__price"><strong>${esc(p.price)}</strong>${p.pricePeriod ? `<span>${esc(p.pricePeriod)}</span>` : ''}</div>${p.priceNote ? `<p class="plan__note">${esc(p.priceNote)}</p>` : ''}`
    : '<div class="plan__price plan__price--quote"><strong>Tailored quote</strong><span>priced to fit your business</span></div>';
  const cta = p.showPrice ? (p.ctaLabel || 'Get started') : 'Get a quote';
  return `<article class="plan${p.highlighted ? ' plan--hl' : ''}">
    ${p.highlighted ? '<span class="plan__ribbon">Most popular</span>' : ''}
    ${p.badge ? `<span class="plan__badge">${esc(p.badge)}</span>` : ''}
    <h3>${esc(p.name)}</h3>
    ${p.description ? `<p class="plan__desc">${esc(p.description)}</p>` : ''}
    ${price}
    ${p.features?.length ? `<ul class="ticks ticks--col ticks--sm">${p.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
    <a class="btn${p.highlighted ? '' : ' btn--ghost'}" href="#quote" data-pick="${esc(p.name)}">${esc(cta)}</a>
  </article>`;
}

function drawPlans() {
  const items = allPlans.filter((p) => p.category === activeTab);
  planList.dataset.count = String(items.length);
  planList.innerHTML = items.length ? items.map(planCard).join('') : '<p class="plans__loading">New packages coming soon. <a href="#quote">Ask us for a quote</a>.</p>';
  planList.querySelectorAll('.plan').forEach((el) => el.classList.add('is-in'));
}

document.querySelector('.tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]'); if (!b) return;
  activeTab = b.dataset.tab;
  for (const t of document.querySelectorAll('.tabs [data-tab]')) t.setAttribute('aria-selected', String(t === b));
  drawPlans();
});

async function loadPlans() {
  try {
    const res = await fetch('/api/plans', { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(res.status);
    allPlans = await res.json();
    if (!allPlans.length) throw new Error('empty');
    drawPlans();
    // Offer each plan in the quote form
    const groups = { restaurant: 'Restaurants & takeaways', custom: 'Websites & apps' };
    for (const [key, label] of Object.entries(groups)) {
      const items = allPlans.filter((p) => p.category === key);
      if (!items.length) continue;
      const g = document.createElement('optgroup'); g.label = label;
      for (const p of items) { const o = document.createElement('option'); o.value = o.textContent = p.name; g.append(o); }
      packageSelect.append(g);
    }
  } catch {
    planList.innerHTML = '<p class="plans__loading">Plans are being updated. <a href="#quote">Ask us for a quote</a>.</p>';
  }
}
// Any "Get a quote" button for a plan preselects it in the form
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-pick]');
  if (!a) return;
  const name = a.dataset.pick;
  if (![...packageSelect.options].some((o) => o.value === name)) { const o = document.createElement('option'); o.value = o.textContent = name; packageSelect.append(o); }
  packageSelect.value = name;
});
loadPlans();

// Quote form: saved to the admin dashboard (Quote requests). Falls back to email if the server can't be reached.
const CONTACT_EMAIL = 'xtrio.co.uk@gmail.com';
const note = quoteForm.querySelector('.form__note');
quoteForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(quoteForm));
  if (!data.name.trim() || !data.message.trim() || !data.email.trim() || !quoteForm.email.checkValidity()) {
    note.textContent = 'Please add your name, a valid email and a short message.';
    note.className = 'form__note is-error';
    return;
  }
  const btn = quoteForm.querySelector('button[type="submit"]');
  btn.disabled = true; note.className = 'form__note'; note.textContent = 'Sending…';
  try {
    const res = await fetch('/api/quote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'send failed');
    quoteForm.innerHTML = `<div class="form__done"><span class="form__done-icon" aria-hidden="true">✓</span><h3>Thank you, ${esc(data.name.split(' ')[0])}!</h3><p>Your request is with us. We'll reply to <b>${esc(data.email)}</b> within one working day.</p><p class="muted">Anything to add? Email <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.</p></div>`;
  } catch (err) {
    btn.disabled = false;
    const subject = encodeURIComponent(`Quote request${data.business ? `: ${data.business}` : ''}`);
    const lines = [`Name: ${data.name}`];
    if (data.business) lines.push(`Business: ${data.business}`);
    lines.push(`Email: ${data.email}`);
    if (data.phone) lines.push(`Phone: ${data.phone}`);
    if (data.package) lines.push(`Interested in: ${data.package}`);
    lines.push(`Budget: ${data.budget}`, `Timeline: ${data.timeline}`, '', data.message);
    const body = encodeURIComponent(lines.join('\n'));
    note.className = 'form__note is-error';
    note.innerHTML = `${esc(err.message !== 'send failed' ? err.message : "Sorry, that didn't send.")} You can <a href="mailto:${CONTACT_EMAIL}?subject=${subject}&body=${body}">email us instead</a>.`;
  }
});
