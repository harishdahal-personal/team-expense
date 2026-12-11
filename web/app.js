import { initAuth, signIn, signOut, getToken, isSignedIn } from './auth.js';

const cfg = window.APP_CONFIG || {};
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CATS = { court: 'Court hire', shuttles: 'Shuttles', racket: 'Rackets & grips', repairs: 'Stringing & repairs', gear: 'Nets & gear', other: 'Other' };
const state = { me: null, sum: null, members: [], txs: [], showAll: false, armed: null };
let armTimer = null, formSig = '', booted = false;

const pad = (n) => (n < 10 ? '0' + n : '' + n);
const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const money = (cents) => (cents < 0 ? '−' : '') + (state.sum ? state.sum.currencySymbol : '$') + (Math.abs(cents) / 100).toFixed(2);
const isAdmin = () => state.me && state.me.role === 'admin';

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2800);
}
function show(id) {
  for (const s of ['screenLoading', 'screenSignin', 'screenNoAccess', 'screenError']) $('#' + s).hidden = s !== id;
  $('#app').hidden = id !== 'app';
  $('#nav').hidden = id !== 'app';
  $('#who').hidden = id !== 'app';
}

/* ---------- API ---------- */
async function api(path, { method = 'GET', body } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (cfg.devLogin) {
    const u = sessionStorage.getItem('sathibhai.devUser');
    if (u) headers['x-dev-user'] = u;
  } else {
    const token = await getToken();
    if (!token) { const e = new Error('Please sign in.'); e.status = 401; throw e; }
    headers.authorization = 'Bearer ' + token;
  }
  const res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || 'Request failed.'); e.status = res.status; throw e; }
  return data;
}

async function loadAll() {
  const [sum, members, txs] = await Promise.all([api('/api/summary'), api('/api/members'), api('/api/transactions?limit=500')]);
  Object.assign(state, { sum, members, txs });
  render();
}

/* ---------- start-up ---------- */
function haveCredentials() { return cfg.devLogin ? !!sessionStorage.getItem('sathibhai.devUser') : isSignedIn(); }

async function boot() {
  show('screenLoading');
  if (!haveCredentials()) return showSignIn();
  try {
    state.me = await api('/api/me');
    await loadAll();
    show('app');
    booted = true;
  } catch (e) {
    if (e.status === 401) return showSignIn();
    if (e.status === 403) { show('screenNoAccess'); return; }
    $('#errText').textContent = e.message || 'Could not load the tracker.';
    show('screenError');
  }
}
function showSignIn(message) {
  $('#signinErr').textContent = message || '';
  $('#devForm').hidden = !cfg.devLogin;
  $('#signInBtn').hidden = !!cfg.devLogin;
  show('screenSignin');
}
function leave() {
  if (cfg.devLogin) { sessionStorage.removeItem('sathibhai.devUser'); location.reload(); } else signOut();
}

/* ---------- rendering ---------- */
function render() {
  const { me, sum } = state;
  $('#whoName').textContent = me.name;
  const role = $('#whoRole'); role.textContent = isAdmin() ? 'Admin' : 'Player'; role.classList.toggle('admin', isAdmin());
  $('#sPool').textContent = money(sum.poolCents);
  $('#sMonth').textContent = money(sum.monthCents);
  const flagged = sum.members.filter((m) => m.flagged);
  $('#sLow').textContent = String(flagged.length);

  // My own balance
  const mine = sum.members.find((m) => m.memberId === me.id);
  $('#minePanel').innerHTML = mine ? '<div class="mine"><div><h2>Your balance</h2><div class="sub">' +
    (mine.flagged ? 'Please top up about ' + esc(money(mine.suggestedCents)) + ' to keep playing.' : 'You are above the alert level.') +
    '</div></div><div class="big ' + (mine.balanceCents < 0 ? 'debt' : '') + '">' + esc(money(mine.balanceCents)) + '</div></div>' : '';
  $('#minePanel').hidden = !mine;

  // Top-up alerts
  const al = $('#alerts');
  if (flagged.length) {
    al.className = 'panel alerts';
    al.innerHTML = '<div class="alerts-head"><div><h2>Top-ups needed</h2><p class="sub">' + flagged.length +
      (flagged.length === 1 ? ' player is' : ' players are') + ' below ' + esc(money(sum.alertBelowCents)) + '.</p></div>' +
      '<button class="btn small" type="button" data-copyall="1">Copy group message</button></div><ul class="alert-list">' +
      flagged.map((x) => '<li><div><span class="who-name">' + esc(x.name) + (x.memberId === me.id ? ' (you)' : '') + '</span> <span class="pill ' + x.status + '">' + (x.status === 'debt' ? 'In debt' : 'Low') + '</span>' +
        '<div class="meta"><span class="mono">' + esc(money(x.balanceCents)) + '</span> left. Suggested top-up <span class="mono">' + esc(money(x.suggestedCents)) + '</span></div></div>' +
        '<button class="btn ghost small" type="button" data-copy="' + x.memberId + '">Copy reminder</button></li>').join('') +
      '</ul><textarea class="copybox" id="copyBox" readonly hidden aria-label="Message to copy"></textarea>';
  } else {
    al.className = 'panel alerts clear';
    al.innerHTML = '<h2>Top-ups</h2><p class="sub">' + (sum.members.length ? 'Everyone is above ' + esc(money(sum.alertBelowCents)) + '. Nobody needs to top up right now.' : 'No players yet.') + '</p>';
  }

  // Balances
  const max = Math.max(sum.alertBelowCents * 3, 1), tick = Math.min(100, sum.alertBelowCents / max * 100);
  $('#balances').innerHTML = sum.members.map((x) => {
    const pct = Math.max(0, Math.min(100, x.balanceCents / max * 100));
    const note = !x.active ? 'Inactive' : x.weeklyCents > 0 ? 'Spends about ' + money(x.weeklyCents) + ' a week' + (x.balanceCents > 0 ? ', about ' + (x.balanceCents / x.weeklyCents).toFixed(1) + ' weeks of play left' : '') : 'No recent spending';
    return '<li class="row' + (!x.active ? ' inactive' : '') + '"><div class="name">' + esc(x.name) + (x.memberId === me.id ? ' (you)' : '') +
      (x.flagged ? ' <span class="pill ' + x.status + '">' + (x.status === 'debt' ? 'In debt' : 'Low') + '</span>' : '') + '</div>' +
      '<div class="amt ' + (x.balanceCents < 0 ? 'debt' : '') + '">' + esc(money(x.balanceCents)) + '</div>' +
      '<div class="meter" aria-hidden="true"><i class="' + x.status + '" data-w="' + pct + '"></i><em data-l="' + tick + '"></em></div>' +
      '<div class="note">' + esc(note) + '</div></li>';
  }).join('') || '<li class="empty">No players yet.</li>';
  document.querySelectorAll('[data-w]').forEach((el) => { el.style.width = el.dataset.w + '%'; });
  document.querySelectorAll('[data-l]').forEach((el) => { el.style.left = el.dataset.l + '%'; });

  // Ledger
  const shown = state.showAll ? state.txs : state.txs.slice(0, 15);
  $('#ledger').innerHTML = shown.map((t) => {
    let desc, who, amt;
    if (t.type === 'deposit') {
      desc = '<span class="tag">Deposit</span>' + (t.note ? '<span class="small">' + esc(t.note) + '</span>' : '');
      who = esc(t.memberName || 'Removed player');
      amt = '<span class="plus mono">+' + esc(money(t.amountCents)) + '</span>';
    } else {
      const n = (t.splits || []).length;
      desc = '<span class="tag">' + esc(CATS[t.category] || 'Expense') + '</span>' + (t.note ? '<span class="small">' + esc(t.note) + '</span>' : '');
      who = n + (n === 1 ? ' player' : ' players') + '<span class="small">' + (t.memberId == null ? 'Paid from fund' : 'Paid by ' + esc(t.memberName || 'a player')) + ' · ' + esc(money(Math.round(t.amountCents / (n || 1)))) + ' each</span>';
      amt = '<span class="mono">−' + esc(money(t.amountCents)) + '</span>';
    }
    const armed = state.armed === t.id;
    return '<tr><td class="mono">' + esc(t.date) + '</td><td>' + desc + '</td><td>' + who + '</td><td class="num">' + amt + '</td><td class="num">' +
      (t.canDelete ? '<button class="btn ghost small danger" type="button" data-del="' + t.id + '">' + (armed ? 'Confirm' : 'Delete') + '</button>' : '') + '</td></tr>';
  }).join('') || '<tr><td colspan="5" class="empty">No entries yet. Record a deposit or an expense.</td></tr>';
  const more = $('#moreBtn'); more.hidden = state.txs.length <= 15; more.textContent = state.showAll ? 'Show latest 15' : 'Show all ' + state.txs.length + ' entries';

  syncForms();
  renderAdmin();
}

function syncForms() {
  const active = state.members.filter((m) => m.active);
  const sig = JSON.stringify([state.me.id, state.me.role, active.map((m) => [m.id, m.name])]);
  if (sig === formSig) return;
  const checked = {}; document.querySelectorAll('#attendees input').forEach((i) => { checked[i.value] = i.checked; });
  const first = !formSig; formSig = sig;
  const opt = (m) => '<option value="' + m.id + '">' + esc(m.name) + '</option>';
  const self = active.filter((m) => m.id === state.me.id);
  const dep = $('#depPlayer'), paid = $('#expPaid'), dv = dep.value, pv = paid.value;
  // Players can only record entries for themselves. Admins can record for anyone, and expenses paid from the fund.
  dep.innerHTML = (isAdmin() ? active : self).map(opt).join('');
  paid.innerHTML = isAdmin() ? '<option value="">Fund</option>' + active.map(opt).join('') : self.map(opt).join('');
  if (dv) dep.value = dv; else dep.value = String(state.me.id);
  if (pv !== undefined && [...paid.options].some((o) => o.value === pv)) paid.value = pv;
  $('#attendees').innerHTML = active.map((m) => '<label><input type="checkbox" value="' + m.id + '"' + (first || checked[m.id] === undefined || checked[m.id] ? ' checked' : '') + '> ' + esc(m.name) + '</label>').join('');
  updateSplit();
}
function updateSplit() {
  const n = document.querySelectorAll('#attendees input:checked').length, a = parseFloat($('#expAmt').value);
  $('#splitPreview').textContent = n ? (a > 0 ? n + ' playing, about ' + money(Math.round(a * 100 / n)) + ' each' : n + ' playing') : 'Select at least one player';
}

function renderAdmin() {
  $('#adminArea').hidden = !isAdmin();
  if (!isAdmin()) return;
  $('#memberList').innerHTML = state.members.map((m) => '<div class="member-row"><div><strong>' + esc(m.name) + '</strong> <span class="pill role' + (m.role === 'admin' ? ' admin' : '') + '">' + (m.role === 'admin' ? 'Admin' : 'Player') + '</span>' +
    (m.active ? '' : ' <span class="pill role">Inactive</span>') +
    '<div class="meta">' + esc(m.email || 'No email') + (m.email ? (m.linked ? ' · <span class="ok-text">has signed in</span>' : ' · not signed in yet') : '') + '</div></div>' +
    '<div class="row-actions"><button class="btn ghost small" type="button" data-role="' + m.id + '">' + (m.role === 'admin' ? 'Make player' : 'Make admin') + '</button>' +
    '<button class="btn ghost small" type="button" data-active="' + m.id + '">' + (m.active ? 'Deactivate' : 'Activate') + '</button></div></div>').join('');
  if (document.activeElement !== $('#setCur')) $('#setCur').value = state.sum.currencySymbol;
  if (document.activeElement !== $('#setThr')) $('#setThr').value = (state.sum.alertBelowCents / 100).toFixed(2);
}

/* ---------- actions ---------- */
async function run(button, errEl, fn, okMsg) {
  if (errEl) errEl.textContent = '';
  if (button) button.disabled = true;
  try { await fn(); await loadAll(); if (okMsg) toast(okMsg); return true; }
  catch (e) {
    if (e.status === 401) { showSignIn('Your sign-in expired. Please sign in again.'); return false; }
    if (errEl) errEl.textContent = e.message; else toast(e.message);
    return false;
  } finally { if (button) button.disabled = false; }
}
function copyOut(text) {
  const fallback = () => { const b = $('#copyBox'); if (b) { b.hidden = false; b.value = text; b.focus(); b.select(); } toast('Select the text and copy it'); };
  try { navigator.clipboard.writeText(text).then(() => toast('Copied'), fallback); } catch { fallback(); }
}
const reminder = (x) => 'Hi ' + x.name + ', your badminton fund balance is ' + money(x.balanceCents) + (x.balanceCents < 0 ? ' (you owe the fund)' : '') +
  '. Please top up about ' + money(x.suggestedCents) + ' so we can keep covering court and shuttle costs. Thanks!';

document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.jump) {
    const el = document.getElementById(d.jump);
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (el) el.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  } else if (d.copy) {
    const x = state.sum.members.find((m) => String(m.memberId) === d.copy); if (x) copyOut(reminder(x));
  } else if (d.copyall) {
    const fl = state.sum.members.filter((m) => m.flagged);
    copyOut('Badminton fund reminder:\n' + fl.map((x) => '- ' + x.name + ': balance ' + money(x.balanceCents) + ', please top up about ' + money(x.suggestedCents)).join('\n') + '\nThanks everyone!');
  } else if (d.del) {
    const id = Number(d.del);
    if (state.armed === id) { state.armed = null; run(b, null, () => api('/api/transactions/' + id, { method: 'DELETE' }), 'Entry deleted'); }
    else { state.armed = id; clearTimeout(armTimer); armTimer = setTimeout(() => { state.armed = null; render(); }, 3500); render(); }
  } else if (d.role) {
    const m = state.members.find((x) => String(x.id) === d.role);
    run(b, null, () => api('/api/members/' + m.id, { method: 'PATCH', body: { role: m.role === 'admin' ? 'user' : 'admin' } }), 'Role updated');
  } else if (d.active) {
    const m = state.members.find((x) => String(x.id) === d.active);
    run(b, null, () => api('/api/members/' + m.id, { method: 'PATCH', body: { active: !m.active } }), m.active ? 'Player deactivated' : 'Player activated');
  }
});
$('#moreBtn').addEventListener('click', () => { state.showAll = !state.showAll; render(); });
$('#allBtn').addEventListener('click', () => { document.querySelectorAll('#attendees input').forEach((i) => { i.checked = true; }); updateSplit(); });
$('#noneBtn').addEventListener('click', () => { document.querySelectorAll('#attendees input').forEach((i) => { i.checked = false; }); updateSplit(); });
$('#attendees').addEventListener('change', updateSplit);
$('#expAmt').addEventListener('input', updateSplit);
$('#signInBtn').addEventListener('click', () => signIn());
$('#signOutBtn').addEventListener('click', leave);
$('#noAccessOut').addEventListener('click', leave);
$('#retryBtn').addEventListener('click', boot);
$('#devForm').addEventListener('submit', (e) => { e.preventDefault(); sessionStorage.setItem('sathibhai.devUser', $('#devEmail').value.trim()); boot(); });

$('#depForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const ok = await run(e.submitter, $('#depErr'), () => api('/api/transactions', { method: 'POST', body: {
    type: 'deposit', memberId: Number($('#depPlayer').value), amount: parseFloat($('#depAmt').value), date: $('#depDate').value || today(), note: $('#depNote').value.trim() } }), 'Deposit added');
  if (ok) { $('#depAmt').value = ''; $('#depNote').value = ''; }
});
$('#expForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const ids = [...document.querySelectorAll('#attendees input:checked')].map((i) => Number(i.value));
  const ok = await run(e.submitter, $('#expErr'), () => api('/api/transactions', { method: 'POST', body: {
    type: 'expense', category: $('#expCat').value, amount: parseFloat($('#expAmt').value), date: $('#expDate').value || today(), note: $('#expNote').value.trim(),
    memberId: $('#expPaid').value ? Number($('#expPaid').value) : null, attendeeIds: ids } }), 'Expense added');
  if (ok) { $('#expAmt').value = ''; $('#expNote').value = ''; updateSplit(); }
});
$('#memberForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const ok = await run(e.submitter, $('#memberErr'), () => api('/api/members', { method: 'POST', body: {
    name: $('#mName').value.trim(), email: $('#mEmail').value.trim() || undefined, role: $('#mRole').value } }), 'Player added');
  if (ok) { $('#mName').value = ''; $('#mEmail').value = ''; $('#mRole').value = 'user'; }
});
$('#setForm').addEventListener('submit', (e) => {
  e.preventDefault();
  run(e.submitter, $('#setErr'), () => api('/api/settings', { method: 'PATCH', body: {
    currencySymbol: $('#setCur').value.trim(), alertBelowCents: Math.round(parseFloat($('#setThr').value) * 100) } }), 'Settings saved');
});
// Other people may have added entries: refresh when the tab comes back into view.
document.addEventListener('visibilitychange', () => { if (!document.hidden && booted && !$('#app').hidden) loadAll().catch(() => {}); });

/* ---------- go ---------- */
$('#depDate').value = today(); $('#expDate').value = today();
$('#expCat').innerHTML = Object.keys(CATS).map((k) => '<option value="' + k + '">' + CATS[k] + '</option>').join('');
const authError = cfg.devLogin ? null : await initAuth(cfg);
if (authError) showSignIn(authError); else boot();
