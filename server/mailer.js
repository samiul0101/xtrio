// Email alerts over SMTP (e.g. Gmail or Hostinger Email). Configured with environment variables:
//   SMTP_HOST, SMTP_PORT (465 or 587), SMTP_USER, SMTP_PASS, optional SMTP_FROM and NOTIFY_EMAIL.
// Without them, nothing is sent and the admin shows email alerts as off.
import nodemailer from 'nodemailer';

const env = (k) => String(process.env[k] || '').trim();
export const NOTIFY_TO = () => env('NOTIFY_EMAIL') || 'xtrio.co.uk@gmail.com';

let transport = null;
export function emailStatus() {
  const host = env('SMTP_HOST') || (/@gmail\.com$/i.test(env('SMTP_USER')) ? 'smtp.gmail.com' : '');
  return { configured: Boolean(host && env('SMTP_USER') && env('SMTP_PASS')), host, user: env('SMTP_USER'), to: NOTIFY_TO() };
}
function getTransport() {
  const st = emailStatus();
  if (!st.configured) return null;
  if (!transport) {
    const port = Number(env('SMTP_PORT') || 465);
    transport = nodemailer.createTransport({
      host: st.host, port, secure: port === 465,
      auth: { user: st.user, pass: env('SMTP_PASS') },
      connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000,
    });
  }
  return transport;
}

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const oneLine = (v) => String(v ?? '').replace(/[\r\n]+/g, ' ').slice(0, 140);

/** Send an email. Returns { sent: true } or { sent: false, error }. Never throws. */
export async function sendMail({ subject, text, html, replyTo }) {
  const t = getTransport();
  if (!t) return { sent: false, error: 'Email alerts are not set up.' };
  try {
    await t.sendMail({ from: env('SMTP_FROM') || `XTRIO website <${emailStatus().user}>`, to: NOTIFY_TO(), subject: oneLine(subject), text, html, replyTo: replyTo || undefined });
    return { sent: true };
  } catch (e) {
    console.error('Email alert failed:', e.code || '', e.message);
    return { sent: false, error: `${e.code ? `${e.code}: ` : ''}${e.message}` };
  }
}

/** Alert for a new quote request from the website. */
export function sendQuoteAlert(q, siteUrl = 'https://xtrio.co.uk') {
  const rows = [
    ['Name', q.name], ['Business', q.business], ['Email', q.email], ['Phone', q.phone],
    ['Interested in', q.package], ['Budget', q.budget], ['Timeline', q.timeline], ['Website', q.website],
  ].filter(([, v]) => v);
  const text = `New quote request from the XTRIO website\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${q.message}\n\nOpen in admin: ${siteUrl}/admin#/quotes\nReply to this email to answer ${q.name} directly.`;
  const html = `<div style="font-family:Arial,sans-serif;color:#0B1533;max-width:560px">
    <h2 style="margin:0 0 12px">New quote request</h2>
    <table style="border-collapse:collapse;width:100%">${rows.map(([k, v]) => `<tr><td style="padding:6px 10px 6px 0;color:#64748B;white-space:nowrap">${esc(k)}</td><td style="padding:6px 0;font-weight:600">${esc(v)}</td></tr>`).join('')}</table>
    <p style="white-space:pre-wrap;background:#F3F7FD;border-radius:10px;padding:12px 14px">${esc(q.message)}</p>
    <p><a href="${esc(siteUrl)}/admin#/quotes" style="display:inline-block;background:#2563EB;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none;font-weight:600">Open in admin</a></p>
    <p style="color:#64748B;font-size:13px">Reply to this email to answer ${esc(q.name)} directly.</p></div>`;
  return sendMail({ subject: `New quote request: ${q.business || q.name}${q.package ? ` (${q.package})` : ''}`, text, html, replyTo: q.email });
}
