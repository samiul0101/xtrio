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

/** The "Android alarm" section. */
export async function drawAlarmPhones(box, { api, esc, ago, guard, toast }) {
  const list = await api('/api/admin/alarm-phones');
  const state = (p) => (!p.online ? '<span class="pill pill--ended">Not connected</span>'
    : p.ready ? '<span class="pill pill--active">Ready</span>' : '<span class="pill pill--paused">Needs setting up in the app</span>');
  box.innerHTML = `
    <div class="card__head pad"><h2>Alarm on Android phones</h2>${app ? '<button class="btn btn--sm btn--ghost" data-alarm-setup>Alarm settings</button>' : `<a class="btn btn--sm btn--ghost" href="${APK}" download>Get the app</a>`}</div>
    ${list.length ? `<table class="table"><tbody>${list.map((p) => `
      <tr><td><b>${esc(p.name)}</b> ${state(p)}<small>${p.lastSeen ? `Last connected ${esc(ago(p.lastSeen))}` : 'Never connected'}${p.battery !== null ? ` · battery ${p.battery}%` : ''}</small></td>
      <td class="num"><button class="link" data-alarm-test="${esc(p.id)}">Test alarm</button> <button class="link link--danger" data-alarm-remove="${esc(p.id)}">Remove</button></td></tr>`).join('')}</tbody></table>`
    : '<p class="muted pad">The XTRIO Admin app for Android sounds an alarm for urgent alerts, even when the phone is locked. Install it and sign in once.</p>'}`;
  box.onclick = guard(async (e) => {
    if (e.target.closest('[data-alarm-setup]')) return app.setup();
    const test = e.target.closest('[data-alarm-test]'); const gone = e.target.closest('[data-alarm-remove]');
    if (test) {
      await api(`/api/admin/alarm-phones/${test.dataset.alarmTest}/test`, { method: 'POST' });
      toast('Lock the phone now. The alarm sounds in about 10 seconds.');
    } else if (gone && confirm('Stop alarms on this phone? You can link it again by signing in on the app.')) {
      await api(`/api/admin/alarm-phones/${gone.dataset.alarmRemove}`, { method: 'DELETE' });
      toast('Phone removed.'); await drawAlarmPhones(box, { api, esc, ago, guard, toast });
    }
  });
}
