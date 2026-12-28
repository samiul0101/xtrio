// "XTRIO Monitor app" on the admin's Monitor page: who can watch the restaurants, and codes for new people.
const APK = '/downloads/xtrio-monitor.apk';

export function createMonitorPeople({ api, esc, ago, guard, toast, dialog }) {
  const section = document.createElement('section');   // the page redraws often, so this element is kept
  section.id = 'monitor-people'; section.className = 'card';
  const pill = (p) => (!p.online ? '<span class="pill pill--ended">Not connected</span>' : p.screen ? '<span class="pill pill--active">Watching in a browser</span>'
    : p.ready ? '<span class="pill pill--active">Ready to ring</span>' : '<span class="pill pill--paused">Finish the alarm set-up in the app</span>');

  async function load() {
    const list = (await api('/api/admin/alarm-phones')).filter((p) => p.role === 'monitor');
    section.innerHTML = `
      <div class="card__head"><h2>XTRIO Monitor app</h2></div>
      <p class="pad muted small">For the people who watch the restaurants. They see live orders and get the alarm, but can't open this admin. It also works in a browser at xtrio.co.uk/monitor.</p>
      <div class="mon-push"><button type="button" class="btn btn--sm" data-person-add>Add a person</button><a class="btn btn--sm btn--ghost" href="${APK}" download>Get the Android app</a></div>
      ${list.length ? `<ul class="mon-devices">${list.map((p) => `<li><span>${esc(p.name)} ${pill(p)}<small>${p.lastSeen ? `Last connected ${esc(ago(p.lastSeen))}` : 'Not connected yet'}${p.battery !== null ? ` · battery ${p.battery}%` : ''}</small></span>
        <span>${p.screen ? '' : `<button type="button" class="link" data-person-test="${esc(p.id)}">Test alarm</button> &nbsp; `}<button type="button" class="link link--danger" data-person-remove="${esc(p.id)}">Remove</button></span></li>`).join('')}</ul>` : ''}`;
  }
  function show(html) { const d = dialog(); d.innerHTML = `<div class="form">${html}</div>`; if (!d.open) d.showModal(); }
  const top = (t) => `<div class="ag-top"><h2>${t}</h2><button type="button" class="btn btn--sm btn--ghost" data-close>Close</button></div>`;
  function add() {
    show(`${top('Add a person')}<form id="person-add" class="form"><label>Name<input name="name" required maxlength="40" placeholder="Rahim" autocomplete="off" /></label><p class="ag-hint">Shown when they tap "I'm on it".</p>
      <div class="admin__actions"><span></span><button class="btn">Get the code</button></div></form>`);
    dialog().querySelector('#person-add').addEventListener('submit', guard(async (e) => {
      e.preventDefault(); const name = e.target.name.value; const r = await api('/api/admin/monitor-codes', { method: 'POST', body: { name } });
      show(`${top(`Code for ${esc(name)}`)}<p class="mon-code">${esc(r.code.slice(0, 3))} ${esc(r.code.slice(3))}</p>
        <ol class="mon-steps"><li>On their phone, open <b>xtrio.co.uk${APK}</b> and install the app.</li><li>Open XTRIO Monitor and type this code.</li><li>Allow what the app asks for, so the alarm works when the phone is locked.</li></ol>
        <p class="ag-hint">The code works once, for ${esc(r.minutes)} minutes.</p>`);
    }));
  }
  section.addEventListener('click', guard(async (e) => {
    const b = e.target.closest('button'); if (!b) return; const s = b.dataset;
    if (s.personAdd !== undefined) add();
    else if (s.personTest) { await api(`/api/admin/alarm-phones/${s.personTest}/test`, { method: 'POST' }); toast('Lock that phone now: alarm in 10 seconds.'); }
    else if (s.personRemove && confirm('Remove this person\'s phone? They need a new code to come back.')) { await api(`/api/admin/alarm-phones/${s.personRemove}`, { method: 'DELETE' }); toast('Removed.'); await load(); }
  }));
  return { section, refresh: () => load().catch((e) => console.warn('Monitor people:', e.message)) };
}
