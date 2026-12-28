// Decides what is wrong at a restaurant, from its last report and our own check of its website.
// Pure functions only (no storage, no clock), so the rules are easy to read and test.
//   red   = call someone now: rings the phone again and again until "Seen"
//   amber = look at it today: one email
const MIN = 60e3;
export const LIMITS = { orderMin: 5, bookingMin: 15, lateMin: 10 };
export const LATE_RING = 15;      // this many minutes past the late limit, a late order rings instead of only showing
const SITE_FAILS = 3;     // website checks in a row (one a minute) before we say it is down
const CALL_BACK_MIN = 5;  // minutes to ring a missed caller back before it is an alert
const CALLS_RED = 3;      // this many at once rings the phone
const SILENT_MIN = 10;    // no report for this long while the website works
export const BACKUP_HOURS = 36; // made every night, so one night was missed
export const FRESH_MIN = 4;      // older reports say nothing about what is waiting right now

const int = (v, max) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0; };
const text = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);
const STAGES = { cooking: 'cooking', ready: 'ready', out: 'out' };
const signed = (v, max) => (Number.isFinite(v) ? Math.max(-max, Math.min(max, Math.round(v))) : null);
const MODES = { delivery: 'delivery', collection: 'collection', table: 'table' };
const list = (v, fn) => (Array.isArray(v) ? v.slice(0, 50).map(fn).filter((x) => x.id) : undefined);
const part = (v, fn) => (v && typeof v === 'object' && !Array.isArray(v) ? fn(v) : undefined);

/** Keep only the fields we know from a restaurant's report. A part it could not read stays undefined. */
export function cleanReport(b = {}) {
  return {
    open: b.open === true,
    orders: list(b.orders, (o) => ({ id: int(o?.id, 1e12), mode: MODES[o?.mode] || '' })),
    active: list(b.active, (o) => ({
      id: int(o?.id, 1e12), mode: MODES[o?.mode] || '', stage: STAGES[o?.stage] || 'cooking', due: /^\d{2}:\d{2}$/.test(o?.due) ? o.due : '',
      mins: int(o?.mins, 1e5), late: signed(o?.late, 1440), driver: o?.driver === true,
    })),
    today: part(b.today, (t) => ({ orders: int(t.orders, 1e5), cancelled: int(t.cancelled, 1e5), accept: Number.isFinite(t.accept) ? int(t.accept, 1e5) : null })),
    calls: part(b.calls, (t) => ({
      set: t.set === true, phones: Number.isFinite(t.phones) ? int(t.phones, 100) : null, backup: t.backup === true, today: int(t.today, 1e5), answered: int(t.answered, 1e5),
      missed: list(t.missed, (c) => ({ id: int(c?.id, 1e12), mins: int(c?.mins, 1e5) })) || [], dropped: list(t.dropped, (c) => ({ id: int(c?.id, 1e12), mins: int(c?.mins, 1e5) })) || [],
    })),
    flow: part(b.flow, (t) => ({
      off: t.off === true, pausedTo: int(t.pausedTo, 1e14), rejected: int(t.rejected, 1e4), recent: Number.isFinite(t.recent) ? int(t.recent, 1e5) : null, usual: Number.isFinite(t.usual) ? int(t.usual, 1e5) : null,
    })),
    bookings: list(b.bookings, (o) => ({ id: int(o?.id, 1e12), mins: int(o?.mins, 1e6) })),
    till: part(b.till, (t) => ({ taking: t.taking === true, off: int(t.off, 1e6) })),
    phones: list(b.phones, (p) => ({
      id: text(p?.id, 12).replace(/[^a-f0-9]/g, ''), name: text(p?.name, 60) || 'Android phone', online: p?.online === true, ok: p?.ok !== false,
      battery: Number.isFinite(p?.battery) && p.battery >= 0 ? int(p.battery, 100) : null, version: text(p?.version, 20), ago: Number.isFinite(p?.ago) ? int(p.ago, 1e7) : null,
    })),
    printers: list(b.printers, (p) => ({ id: text(p?.id, 20).replace(/[^a-z0-9]/gi, ''), name: text(p?.name, 40) || 'Printer', waiting: int(p?.waiting, 1000), why: text(p?.why, 160) })),
    texts: part(b.texts, (t) => ({ set: t.set === true, ready: t.ready === true, failed: int(t.failed, 1e5), battery: Number.isFinite(t.battery) ? int(t.battery, 100) : null })),
    email: part(b.email, (t) => ({ set: t.set === true, failing: t.failing === true, stuck: int(t.stuck, 1e5) })),
    login: part(b.login, (t) => ({ failed: int(t.failed, 1e5) })),
    card: part(b.card, (t) => ({ set: t.set === true, on: t.on === true, test: t.test === true, blocked: t.blocked === true, failed: int(t.failed, 1e5), refunds: int(t.refunds, 1e5) })),
    backup: part(b.backup, (t) => ({ hours: Number.isFinite(t.hours) ? int(t.hours, 1e5) : null })),   // null = there is none at all
    errors: part(b.errors, (t) => ({ n: int(t.n, 1e5) })),
    services: list(b.services, (s) => ({ id: text(s?.id, 30).replace(/[^a-z0-9-]/gi, ''), text: text(s?.text, 200) })),
  };
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const mins = (n) => (n < 60 ? `${n} min` : n < 1440 ? `${Math.floor(n / 60)} h ${n % 60} min` : plural(Math.floor(n / 1440), 'day'));

const stuckAt = (o) => (o.stage === 'out' ? 'still on the road' : o.stage === 'cooking' ? 'not marked ready' : o.driver ? 'ready but not sent out' : 'ready but has no driver');

/**
 * What is wrong now.
 * link: { limits }, state: { at, report, seen: { orderId: firstSeenMs } }, check: { fails, why }
 * Returns { problems: [{ key, level, title, detail, ids? }], unknown: Set of keys we can't judge right now }.
 */
export function judge({ link, state, check, now }) {
  const out = []; const unknown = new Set();
  const limits = { ...LIMITS, ...(link.limits || {}) };
  const add = (key, level, title, detail = '', ids) => out.push({ key, level, title, detail, ...(ids ? { ids } : {}) });
  const down = (check?.fails || 0) >= SITE_FAILS;
  if (down) add('site', 'red', 'Website is down', `${check.why || 'It does not answer'}. Customers can't order.`);

  const age = state?.at ? (now - state.at) / MIN : null;
  if (!down && age !== null && age >= SILENT_MIN) add('silent', 'amber', 'No reports from the website', `The website opens, but the last report was ${mins(Math.floor(age))} ago. Orders are not being watched.`);
  // Nothing new heard: open problems stay as they were, they are neither solved nor new
  if (age === null || age >= FRESH_MIN) return { problems: out, unknown: 'all' };

  const r = state.report;
  const need = (name, keys) => { if (r[name] === undefined) { keys.forEach((k) => unknown.add(k)); return false; } return true; };

  if (need('orders', ['orders'])) {
    const late = r.orders.map((o) => ({ ...o, wait: Math.floor((now - (state.seen?.[o.id] ?? now)) / MIN) })).filter((o) => o.wait >= limits.orderMin);
    if (late.length) add('orders', 'red', late.length === 1 ? `Order #${late[0].id} not accepted` : `${late.length} orders not accepted`,
      late.slice(0, 6).map((o) => `#${o.id}${o.mode ? ` ${o.mode}` : ''}, waiting ${mins(o.wait)}`).join(' · '), late.map((o) => o.id));
  }
  // Past the promised time. Amber first, red (rings) when it gets worse. A finished collection order waits for its customer, so it is never late.
  // Older restaurant websites don't send these orders at all, so nothing is known about them.
  if (need('active', ['late'])) {
    const late = r.active.filter((o) => o.late !== null && !(o.stage === 'ready' && o.mode !== 'delivery')).map((o) => ({ ...o, late: o.late + Math.floor(age) })).filter((o) => o.late >= limits.lateMin);
    const bad = late.filter((o) => o.stage !== 'out' && o.late >= limits.lateMin + LATE_RING);
    const show = [...(bad.length ? bad : late)].sort((a, b) => b.late - a.late);
    if (show.length) add('late', bad.length ? 'red' : 'amber', show.length === 1 ? `Order #${show[0].id} is running late` : `${show.length} orders are running late`,
      show.slice(0, 6).map((o) => `#${o.id}${o.mode ? ` ${o.mode}` : ''}, due ${o.due}, ${mins(o.late)} late, ${stuckAt(o)}`).join(' · '), show.map((o) => o.id));
  }
  if (need('bookings', ['bookings'])) {
    const late = r.bookings.filter((b) => b.mins >= limits.bookingMin);
    if (late.length) add('bookings', 'red', late.length === 1 ? `Table booking #${late[0].id} not confirmed` : `${late.length} table bookings not confirmed`,
      late.slice(0, 6).map((b) => `#${b.id}, waiting ${mins(b.mins)}`).join(' · '), late.map((b) => b.id));
  }
  if (need('till', ['till']) && r.till.taking && r.till.off >= 10) add('till', 'red', 'No till or till phone is open', `Open for orders, but nothing rings at the restaurant. Off for ${mins(r.till.off)}.`);
  // A till phone that is on but can't do its job. One that is switched off is only shown: the red till alert covers "nothing rings".
  // Older restaurant websites don't send phones at all, so nothing is known about them.
  if (r.phones === undefined) unknown.add('phone:');
  else if (r.till?.taking) for (const p of r.phones.filter((x) => x.online)) {
    if (!p.ok) add(`phone:${p.id}`, 'amber', 'A till phone can\'t ring', `${p.name}: notifications are blocked. Open SC Till on it and follow the setup.`);
    else if (p.battery !== null && p.battery <= 15) add(`phone:${p.id}`, 'amber', 'Till phone battery is low', `${p.name}: ${p.battery}%. Ask them to plug it in.`);
  }
  // Phone calls: a customer who was not answered or was cut off, and nobody rang back
  if (need('calls', ['calls', 'dropped', 'line'])) {
    const missed = r.calls.missed.filter((c) => c.mins >= CALL_BACK_MIN); const cut = r.calls.dropped;
    const waited = (l) => `Longest: ${mins(Math.max(...l.map((c) => c.mins)))} ago. The numbers are on the till, under Calls.`;
    if (missed.length) add('calls', missed.length >= CALLS_RED ? 'red' : 'amber', `${plural(missed.length, 'missed call')} not rung back`, waited(missed), missed.map((c) => c.id));
    if (cut.length) add('dropped', cut.length >= CALLS_RED ? 'red' : 'amber', `${plural(cut.length, 'call')} cut off`, `${cut.length >= CALLS_RED ? 'The line or the Wi-Fi at the restaurant may be bad. ' : ''}${waited(cut)}`, cut.map((c) => c.id));
    if (r.open && r.calls.set && r.calls.phones === 0 && !r.calls.backup) add('line', 'amber', 'No phone is on to answer calls', 'Callers go to voicemail. Ask them to open SC Calls on a phone.');
  }
  if (need('flow', ['off', 'rejected', 'quiet'])) {
    if (r.flow.off) add('off', 'amber', 'Online orders are switched off', 'The restaurant is open, but customers can\'t order. They won\'t come back on by themselves.');
    if (r.flow.rejected >= 3) add('rejected', 'amber', `${r.flow.rejected} orders rejected in an hour`, 'Too busy, or something is sold out? Pausing orders for a while may be better.');
    if (r.flow.recent === 0 && r.flow.usual >= 3 && !r.flow.off && r.flow.pausedTo <= now) add('quiet', 'amber', 'No orders for 90 minutes', `Usually about ${r.flow.usual} at this time. Check that the website takes an order.`);
  }
  // A printer with tickets that did not come out: the kitchen may not know about an order. A known fault with nothing waiting yet is amber.
  // Older restaurant websites don't send printers at all.
  if (r.printers === undefined) unknown.add('printer:');
  else for (const p of r.printers) {
    if (p.waiting) add(`printer:${p.id}`, 'red', `${plural(p.waiting, 'kitchen ticket')} not printed`, `${p.name}: ${p.why || 'The printer is not answering.'}`);
    else if (p.why && r.till?.taking) add(`printer:${p.id}`, 'amber', /paper/i.test(p.why) ? 'Printer is out of paper' : 'Printer has a problem', `${p.name}: ${p.why}`);
  }
  if (need('texts', ['texts', 'texts-failed', 'battery']) && r.texts.set) {
    if (!r.texts.ready) add('texts', r.open ? 'red' : 'amber', 'Texts are not working', 'The text phone is offline and there is no backup. Customers get no login codes.');
    if (r.texts.failed) add('texts-failed', 'amber', `${plural(r.texts.failed, 'text')} failed`, 'In the last 30 minutes.');
    if (r.texts.battery !== null && r.texts.battery <= 20) add('battery', 'amber', 'Text phone battery is low', `${r.texts.battery}% and not charging.`);
  }
  if (need('email', ['email'])) {
    if (r.email.set && r.email.failing) add('email', 'amber', 'Emails are not sending', 'The mail server refused the last email. Order emails to the owner may be missing.');
    else if (r.email.stuck) add('email', 'amber', 'Alert emails are stuck', `${plural(r.email.stuck, 'alert')} waiting over 10 minutes.`);
  }
  if (need('login', ['login']) && r.login.failed) add('login', r.login.failed >= 3 ? 'red' : 'amber', `${plural(r.login.failed, 'customer')} could not log in`, 'In the last 2 hours. Numbers to call are in the restaurant\'s own alert emails.');
  if (need('card', ['card', 'refund', 'card-test'])) {
    if (r.card.blocked) add('card', 'red', 'Card payments are off', 'Stripe is not letting the restaurant\'s account take cards.');
    else if (r.card.failed) add('card', r.card.failed >= 2 ? 'red' : 'amber', 'Card payment is failing', `${plural(r.card.failed, 'customer')} could not start a card payment in the last 30 minutes.`);
    if (r.card.refunds) add('refund', 'amber', `${plural(r.card.refunds, 'card refund')} failed`, 'In the last 24 hours. Refund by hand in Stripe.');
    if (r.card.on && r.card.test) add('card-test', 'amber', 'Card payments are in TEST mode', 'Real cards are not charged.');
  }
  if (need('errors', ['errors']) && r.errors.n >= 5) add('errors', 'red', 'The website is showing errors', `${r.errors.n} errors in 10 minutes.`);
  if (need('backup', ['backup']) && (r.backup.hours === null || r.backup.hours >= BACKUP_HOURS)) add('backup', 'amber', 'The nightly backup is not working',
    `${r.backup.hours === null ? 'There is no backup of the orders and customers' : `The last good backup was ${r.backup.hours < 72 ? `${r.backup.hours} hours` : `${Math.floor(r.backup.hours / 24)} days`} ago`}. Check the disk space in the hosting panel, or make one in the restaurant's admin under System.`);
  if (r.services === undefined) unknown.add('svc:');
  else for (const s of r.services) add(`svc:${s.id}`, 'amber', /credit|low|limit/i.test(s.id) ? 'Credit is low or used up' : 'A paid service has a problem', s.text);
  return { problems: out, unknown };
}
export const isUnknown = (unknown, key) => (unknown === 'all' ? key !== 'site' && key !== 'silent' : unknown.has(key) || ['svc:', 'phone:', 'printer:'].some((p) => key.startsWith(p) && unknown.has(p)));

/** The colour of a restaurant on the Monitor page. */
export function levelOf({ state, alerts, paused }) {
  if (paused) return 'off';
  if (alerts.some((a) => a.level === 'red')) return 'red';
  if (alerts.length) return 'amber';
  return state?.at ? 'green' : 'off';
}
