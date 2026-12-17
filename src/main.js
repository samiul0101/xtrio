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
document.querySelectorAll('.card, .steps li, .work, .pricing, .contact, .section__head')
  .forEach((el) => { el.classList.add('reveal'); io.observe(el); });

// Contact form
// There is no server-side handler yet, so this opens the visitor's email app
// with the enquiry pre-filled. Swap for a real endpoint (e.g. Formspree or a
// small API) when one is set up.
const CONTACT_EMAIL = 'hello@xtrio.co.uk';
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
