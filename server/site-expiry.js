// When does a website's security certificate run out, and when does its domain name?
// Both are public facts: the certificate is read from the website itself, the domain's end date from its registry
// (RDAP; the list of registries comes from IANA). A date we can't read is null: "not known", never a problem.
import tls from 'node:tls';

const DAY = 864e5;
const REGISTRIES = 'https://data.iana.org/rdap/dns.json';
const get = (url) => fetch(url, { signal: AbortSignal.timeout(15e3), headers: { Accept: 'application/rdap+json, application/json', 'User-Agent': 'XTRIO-Monitor' } });

/** { from, to } in ms, or null. Only reads the dates; an expired certificate must be readable too, so it isn't verified. */
export function certDates(host, port = 443) {
  return new Promise((resolve) => {
    const s = tls.connect({ host, port, servername: host, rejectUnauthorized: false });
    const done = (v) => { clearTimeout(t); s.destroy(); resolve(v); };
    const t = setTimeout(() => done(null), 15e3);
    s.on('error', () => done(null));
    s.on('secureConnect', () => {
      const c = s.getPeerCertificate(); const from = Date.parse(c?.valid_from); const to = Date.parse(c?.valid_to);
      done(from && to ? { from, to } : null);
    });
  });
}

let registries = null; let readAt = 0;
async function registryOf(tld) {
  if (!registries || Date.now() - readAt > 7 * DAY) {
    const r = await get(REGISTRIES);
    if (!r.ok) throw new Error(`IANA answered ${r.status}`);
    registries = new Map((await r.json()).services.flatMap(([names, urls]) => names.map((n) => [n, urls.find((u) => u.startsWith('https:'))]))); readAt = Date.now();
  }
  return registries.get(tld);
}
/** { name, to } or null. "order.shop.co.uk" is not registered itself, so the shorter names are tried after it. */
export async function domainDate(host) {
  try {
    const labels = host.replace(/^www\./, '').split('.'); const base = await registryOf(labels.at(-1));
    if (!base) return null;
    for (let i = 0; i < labels.length - 1; i += 1) {
      const name = labels.slice(i).join('.'); const r = await get(`${base.replace(/\/?$/, '/')}domain/${name}`);
      if (r.ok) { const to = Date.parse((await r.json()).events?.find((e) => e.eventAction === 'expiration')?.eventDate); return to ? { name, to } : null; }
      if (r.status !== 404 && r.status !== 400) return null;
    }
  } catch (e) { console.error('Domain date:', e.message); }
  return null;
}

/** Look again when it is time; keeps an older date when it can't be read now. old may be undefined. */
export async function lookExpiry(id, url, old, now = Date.now()) {
  const u = new URL(url); const same = old?.url === url ? old : null;
  const [c, d] = await Promise.all([u.protocol === 'https:' ? certDates(u.hostname) : null, domainDate(u.hostname)]);
  const x = { id, url, at: now, cert: c || same?.cert || null, domain: d || same?.domain || null, createdAt: old?.createdAt || new Date(now).toISOString() };
  // Every 12 hours; every hour while something is running out (it may be renewed any moment) or couldn't be read
  x.nextAt = now + (!c || !d || expiryProblems(x, now).length ? 1 : 12) * 36e5;
  return x;
}

const day = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });
const left = (t, now) => { const n = Math.floor((t - now) / DAY); return n < 0 ? 'has run out' : n === 0 ? 'runs out today' : `runs out in ${n} ${n === 1 ? 'day' : 'days'}`; };
/** Certificates renew themselves with a third of their life left, so less than a sixth means the renewal isn't working. */
export function expiryProblems(x, now) {
  const out = [];
  if (x?.cert) {
    const rest = x.cert.to - now;
    if (rest < (x.cert.to - x.cert.from) / 6) out.push({ key: 'cert', level: rest < 2 * DAY ? 'red' : 'amber', title: `Security certificate ${left(x.cert.to, now)}`, detail: `${day(x.cert.to)}. It should renew by itself, but it hasn't. After that date browsers warn people away from the website. Renew SSL in the hosting panel.` });
  }
  if (x?.domain) {
    const rest = x.domain.to - now;
    if (rest < 21 * DAY) out.push({ key: 'domain', level: rest < 3 * DAY ? 'red' : 'amber', title: `Domain name ${left(x.domain.to, now)}`, detail: `${x.domain.name}, ${day(x.domain.to)}. Without it the website and its email addresses stop. Check auto-renew and the bank card where the domain was bought.` });
  }
  return out;
}
