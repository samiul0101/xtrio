// The XTRIO Admin Android app: sounds an alarm on a locked phone when a business needs attention.
// Inside the app, window.XtrioApp links the phone once you are signed in. Elsewhere this only lists the phones.
const app = window.XtrioApp;
const APK = '/downloads/xtrio-admin.apk';

/** Call after sign-in. Gives this phone its own key for alerts. */
export async function linkThisPhone(api) {
  if (!app || app.linked()) return;
  const r = await api('/api/admin/alarm-phones', { method: 'POST', body: { device: app.device(), name: app.name() } });
  app.link(r.token);
}

/** The "Alarm on Android phones" section of the Monitor page. The page redraws often, so the section element is kept. */
export function createAlarmPhones({ api, esc, ago, guard, toast }) {
  const section = document.createElement('section');
  section.id = 'alarm-phones'; section.className = 'card';
  const state = (p) => (!p.online ? '<span class="pill pill--ended">Not connected</span>'
    : p.ready ? '<span class="pill pill--active">Ready</span>' : '<span class="pill pill--paused">Finish setting up in the app</span>');

  let works = false;   // at least one phone would sound now

  async function load() {
    const all = await api('/api/admin/alarm-phones'); const list = all.filter((p) => p.role === 'admin');   // XTRIO Monitor phones have their own section
    works = all.some((p) => p.online && p.ready);
    section.innerHTML = `
      <div class="card__head"><h2>Alarm on Android phones</h2></div>
      <p class="pad muted small">The XTRIO Admin app for Android sounds an alarm for red alerts until you deal with them, even when the phone is locked. ${app ? '' : 'Install it, open it and sign in once.'}</p>
      <div class="mon-push">${app ? '<button type="button" class="btn btn--sm" data-alarm-setup>Alarm settings on this phone</button>' : `<a class="btn btn--sm" href="${APK}" download>Get the Android app</a>`}</div>
      ${list.length ? `<ul class="mon-devices">${list.map((p) => `<li><span>${esc(p.name)} ${state(p)}<small>${p.lastSeen ? `Last connected ${esc(ago(p.lastSeen))}` : 'Not connected yet'}${p.battery !== null ? ` · battery ${p.battery}%` : ''}</small></span>
        <span><button type="button" class="link" data-alarm-test="${esc(p.id)}">Test alarm</button> &nbsp; <button type="button" class="link link--danger" data-alarm-remove="${esc(p.id)}">Remove</button></span></li>`).join('')}</ul>` : ''}`;
  }
  section.addEventListener('click', guard(async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.alarmSetup !== undefined) app.setup();
    else if (b.dataset.alarmTest) {
      await api(`/api/admin/alarm-phones/${b.dataset.alarmTest}/test`, { method: 'POST' });
      toast('Lock the phone now: alarm in 10 seconds.');
    } else if (b.dataset.alarmRemove && confirm('Stop alarms on this phone? Sign in again in the app to turn them back on.')) {
      await api(`/api/admin/alarm-phones/${b.dataset.alarmRemove}`, { method: 'DELETE' });
      toast('Phone removed.'); await load();
    }
  }));
  return { section, works: () => works, refresh: () => load().catch((e) => console.warn('Alarm phones:', e.message)) };
}
