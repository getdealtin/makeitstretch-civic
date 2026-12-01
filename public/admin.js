// Admin page: one page for review, overdue listings, invite links, the directory,
// translation sign-off and (from Phase 4) activity. English only; for the operator.

import EN from '/i18n/en.js';

const root = document.getElementById('admin');
// Plain-English names for the codes events store (the same words visitors see on the site).
const label = (prefix, code, extra = {}) => extra[code] || EN[prefix + code] || code;
const reasonName = code => label('cu_', code, { unsaid: 'Didn’t say' });
const boxFoodName = code => label('box_food_', code);
const avoidName = code => label('avoid_', code);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const day = iso => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—');
const ago = iso => (iso ? Math.floor((Date.now() - new Date(iso)) / 864e5) : null);

const KIND = { pantry: 'Food pantry', fridge: 'Community fridge', meals: 'Meal site', mutual_aid: 'Mutual aid', other: 'Other' };
const OFFER = { groceries: 'Groceries', produce: 'Fresh produce', meals: 'Hot meals', baby: 'Baby supplies', hygiene: 'Hygiene items', other: 'Other' };
const LANG = { en: 'English', es: 'Spanish', vi: 'Vietnamese', zh: 'Chinese', ar: 'Arabic', other: 'Other' };
const ACCESS = { walkup: 'Walk-up', appointment: 'Appointment', both: 'Walk-up or appointment' };
const LANG_NAME = { es: 'Spanish (Español)', vi: 'Vietnamese (Tiếng Việt)', 'zh-Hans': 'Chinese, Simplified (中文)' };
const SOURCE = { invite: 'Invite link', public: 'Public form', admin: 'Added by you' };

let city = new URLSearchParams(location.search).get('city') || '';
let data = null;
let days = 30;

async function api(path, body) {
  const r = await fetch('/api/admin' + path + (body ? '' : (path.includes('?') ? '&' : '?') + 'city=' + encodeURIComponent(city)), body
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ city, ...body }) }
    : {});
  const j = await r.json().catch(() => ({}));
  return { status: r.status, ...j };
}

function toast(msg) {
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.append(t); setTimeout(() => t.remove(), 2600);
}

async function load() {
  const r = await api('/summary?days=' + days);
  if (r.status === 401) return renderLogin();
  if (r.status === 503) {
    root.innerHTML = `<div class="login"><h1>Admin isn't set up yet</h1><p>Add an <code>ADMIN_KEY</code> environment variable (your admin password) to the Render service, then reload.</p></div>`;
    return;
  }
  if (r.status !== 200) { root.innerHTML = `<p class="error">Couldn't load the admin data (${esc(r.error || r.status)}). Check the database settings.</p>`; return; }
  data = r; city = r.city;
  render();
}

function renderLogin(failed) {
  root.innerHTML = `
    <form class="login" id="login">
      <h1>Admin sign-in</h1>
      <label for="pw">Password</label>
      <input id="pw" type="password" autocomplete="current-password" required>
      ${failed ? '<p class="error" role="alert">That password didn’t match.</p>' : ''}
      <button class="btn btn-primary" type="submit">Sign in</button>
    </form>`;
  root.querySelector('#pw').focus();
  root.querySelector('#login').onsubmit = async e => {
    e.preventDefault();
    const r = await api('/login', { password: root.querySelector('#pw').value });
    r.ok ? load() : renderLogin(true);
  };
}

// ── Rendering ───────────────────────────────────────────────────
const details = (p, { showPrivate = true } = {}) => `
  <dl class="kv">
    <dt>Type</dt><dd>${esc(KIND[p.kind] || p.kind)}</dd>
    <dt>Address</dt><dd>${esc([p.address, p.city, p.zip].filter(Boolean).join(', ') || '—')}</dd>
    <dt>Hours</dt><dd>${esc(p.hours || '—')}</dd>
    <dt>How to get food</dt><dd>${esc(ACCESS[p.access] || '—')}${p.id_required === true ? ' · ID required' : p.id_required === false ? ' · No ID needed' : ''}</dd>
    <dt>Offers</dt><dd>${esc((p.offers || []).map(o => OFFER[o]).join(', ') || '—')}</dd>
    <dt>Languages</dt><dd>${esc((p.languages || []).map(l => LANG[l]).join(', ') || '—')}</dd>
    <dt>Phone / web</dt><dd>${esc(p.phone || '—')}${p.website ? ` · <a href="${esc(p.website)}" target="_blank" rel="noopener">${esc(p.website)}</a>` : ''}</dd>
    ${p.description ? `<dt>About</dt><dd>${esc(p.description)}</dd>` : ''}
  </dl>
  ${showPrivate ? `<dl class="kv private">
    <dt>Contact (private)</dt><dd>${esc(p.contact_name || '—')}${p.contact_email ? ` · <a href="mailto:${esc(p.contact_email)}">${esc(p.contact_email)}</a>` : ''}${p.contact_phone ? ` · <a href="tel:${esc(p.contact_phone)}">${esc(p.contact_phone)}</a>` : ''}</dd>
    ${p.admin_note ? `<dt>Your note</dt><dd>${esc(p.admin_note)}</dd>` : ''}
  </dl>` : ''}`;

const btn = (label, act, id, cls = '') => `<button class="btn-xs ${cls}" data-act="${act}" data-id="${esc(id)}">${esc(label)}</button>`;

// ── Community recipes (owner decisions, Nov 22 2026): review what neighbors shared at /share-a-meal ──
// The site checks each one first (cost, calories, what it contains, duplicates, safety, the name shown and
// how often it would show up in plans), so most are one tap. Nothing reaches plans until it's approved.
const SLOT_NAME = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner' };
const CONTAINS = { gluten: 'gluten', dairy: 'dairy', meat: 'meat', pork: 'pork', eggs: 'eggs', peanuts: 'peanuts', fish: 'fish', halal: 'not halal', kosher: 'not kosher', diabetic: 'not for diabetic diets', low_sodium: 'not low sodium' };
const LANG_NAME_SHORT = { en: 'English', es: 'Spanish', vi: 'Vietnamese', 'zh-Hans': 'Chinese' };
function communityHtml(list) {
  const pending = (list || []).filter(r => r.status === 'pending'), live = (list || []).filter(r => r.status === 'approved');
  const head = `<h2 id="h-comm">Recipes to review <small>${pending.length}</small></h2>
    <p class="a-hint">Shared at /share-a-meal. Nothing reaches plans until you approve it. Approved recipes join plans within 10 minutes.</p>`;
  if (list === null) return `<section class="a-section" id="community" aria-labelledby="h-comm">${head}<p class="empty">Couldn’t load recipes. Check the database connection.</p></section>`;
  const card = r => `<article class="card comm" data-comm="${esc(r.id)}">
    <div class="card-head"><h3>${esc(r.title)}</h3><span class="muted" style="font:13px var(--font-label)">sent ${day(r.submitted_at)}</span></div>
    <p class="muted" style="font:14px var(--font-label);margin:0 0 8px">${esc(SLOT_NAME[r.slot])} · serves ${esc(r.serves)}${r.origin ? ` · from “${esc(r.origin)}”` : ''} · ${r.shared_by ? `shared by ${esc(r.shared_by)}` : 'shared by a neighbor'}${r.lang !== 'en' ? ` · written in ${esc(LANG_NAME_SHORT[r.lang] || r.lang)}` : ''}</p>
    <div class="comm-checks" id="check-${esc(r.id)}"><p class="muted">Checking cost, calories and how often it would show up…</p></div>
    <details><summary>See the recipe</summary>
      <ul>${r.ingredients.map(i => `<li>${esc(i.word)}${i.amount ? ` (${esc(i.amount)})` : ''}</li>`).join('')}${(r.extras || []).map(x => `<li>${esc(x)} <span class="tag">You’ll also need</span></li>`).join('')}</ul>
      <p class="msg-text">${esc(r.steps)}</p></details>
    <div class="comm-edit" id="edit-${esc(r.id)}" hidden>
      <label>Name of the dish <input data-f="title" value="${esc(r.title)}" maxlength="80"></label>
      <label>Steps <textarea data-f="steps" rows="5" maxlength="1500">${esc(r.steps)}</textarea></label>
      <label>Serves <input data-f="serves" type="number" min="1" max="20" value="${esc(r.serves)}"></label>
      <label>Meal <select data-f="slot">${Object.entries(SLOT_NAME).map(([k, v]) => `<option value="${k}" ${k === r.slot ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label>Where it’s from <input data-f="origin" value="${esc(r.origin || '')}" maxlength="80"></label>
      <label>Name shown (blank = “a neighbor”) <input data-f="shared_by" value="${esc(r.shared_by || '')}" maxlength="40"></label>
      <div class="actions"><button class="btn-xs go" data-comm-save="${esc(r.id)}">Save and approve</button><button class="btn-xs" data-comm-cancel="${esc(r.id)}">Cancel</button></div>
    </div>
    <div class="actions comm-actions" id="act-${esc(r.id)}">
      <button class="btn-xs go" data-comm-act="approve" data-id="${esc(r.id)}">Approve and add to plans</button>
      <button class="btn-xs" data-comm-editopen="${esc(r.id)}">Edit, then approve</button>
      <button class="btn-xs" data-comm-act="reject" data-id="${esc(r.id)}">Not this one</button>
    </div>
  </article>`;
  return `<section class="a-section" id="community" aria-labelledby="h-comm">${head}
    ${pending.length ? pending.map(card).join('') : '<p class="empty">Nothing to review.</p>'}
    ${live.length ? `<details class="comm-live"><summary>In plans now (${live.length})</summary>
      <ul>${live.map(r => `<li>${esc(r.title)} <span class="muted">· ${r.shared_by ? esc(r.shared_by) : 'a neighbor'} · approved ${day(r.reviewed_at)}</span>
        <button class="btn-xs" data-comm-act="remove" data-id="${esc(r.id)}">Take out of plans</button></li>`).join('')}</ul></details>` : ''}
  </section>`;
}
async function loadChecks() {
  for (const el of root.querySelectorAll('[data-comm]')) {
    const id = el.dataset.comm, box = root.querySelector(`#check-${id}`);
    const c = await api(`/community/${id}/check`);
    if (!c.ok) { box.innerHTML = '<p class="muted">Couldn’t run the checks.</p>'; continue; }
    const ok = t => `<li><span class="ok" aria-hidden="true">✓</span> ${t}</li>`, warn = t => `<li><span class="warn" aria-hidden="true">!</span> <b>${esc(t)}</b></li>`;
    box.innerHTML = `${c.perServing ? `<div class="comm-stats"><div><b>$${c.perServing.cost.toFixed(2)}</b><span>a serving</span></div><div><b>${c.perServing.calories}</b><span>calories</span></div><div><b>${c.perServing.protein} g</b><span>protein</span></div></div>` : ''}
      <ul class="comm-list">
        ${c.perServing && !c.blocked ? ok('All foods are on the priced list') : ''}
        ${c.extras.length ? ok(`“You’ll also need”: ${esc(c.extras.join(', '))}`) : ''}
        ${ok(c.contains.length ? `Tagged from the foods: <b>${esc(c.contains.map(k => CONTAINS[k] || k).join(', '))}</b>` : 'Tagged from the foods: no gluten, dairy, meat, pork, eggs, peanuts or fish')}
        ${(c.blocking || []).map(warn).join('')}
        ${c.flags.map(warn).join('')}
        ${c.shown ? ok(`Would show up in ${c.shown} of ${c.tried} sample plans`) : warn(`Would show up in 0 of ${c.tried} sample plans. Approving it still lets families swap to it.`)}
        <li><span class="muted">Shown as written in every language until it’s translated.</span></li>
      </ul>${c.blocked ? '<p class="a-hint"><b>Can’t be approved yet.</b> Its main foods need to be added to the priced list first.</p>' : ''}`;
    if (c.blocked) root.querySelectorAll(`#act-${id} [data-comm-act="approve"], #edit-${id} [data-comm-save]`).forEach(b => { b.disabled = true; });
  }
}

// ── Messages (owner decision, Nov 22 2026): "Stay connected" sign-ups from the About page, every site ──
const ROLE_NAME = { resident: 'Resident', partner: 'Partner or organization', press: 'Press or media', other: 'Something else' };
// Nov 22 2026: written messages are a to-do list (reply, then Done); email-only sign-ups are the mailing
// list (copy all or download, delete on request). Answered messages stay on record, folded.
const toAnswer = list => (list || []).filter(m => m.message && !m.done_at);
const msgMeta = m => `<span class="tag">${esc(ROLE_NAME[m.role] || m.role)}</span> <span class="muted" style="font:13px var(--font-label)">${day(m.created_at)}${m.lang && m.lang !== 'en' ? ` · ${esc(m.lang)}` : ''}</span>`;
function messagesHtml(list) {
  if (list === null) return `<section class="a-section" id="messages" aria-labelledby="h-msg"><h2 id="h-msg">Messages</h2><p class="empty">Couldn’t load messages. Check the database connection.</p></section>`;
  const open = toAnswer(list), answered = list.filter(m => m.message && m.done_at), signups = list.filter(m => !m.message);
  const card = m => `<article class="card msg">
      <div class="card-head"><h3><a href="mailto:${esc(m.email)}">${esc(m.email)}</a></h3><span>${msgMeta(m)}</span></div>
      <p class="msg-text">${esc(m.message)}</p>
      <div class="actions"><a class="btn-xs go" href="mailto:${esc(m.email)}?subject=${encodeURIComponent('Make It Stretch')}">Reply by email</a>
        <button class="btn-xs" data-done-msg="${esc(m.id)}">Done</button><button class="btn-xs" data-del-msg="${esc(m.id)}">Delete</button></div>
    </article>`;
  return `<section class="a-section" id="messages" aria-labelledby="h-msg">
    <h2 id="h-msg">Messages to answer <small>${open.length}</small></h2>
    <p class="a-hint">People who wrote something on "Stay connected" (About page). Reply by email, then tap Done.</p>
    ${open.length ? open.map(card).join('') : '<p class="empty">Nothing to answer.</p>'}
    ${answered.length ? `<details class="msg-fold"><summary>Answered (${answered.length})</summary><ul class="msg-rows">${answered.map(m => `<li><a href="mailto:${esc(m.email)}">${esc(m.email)}</a> ${msgMeta(m)}
      <span class="muted">· done ${day(m.done_at)}</span><p class="msg-text">${esc(m.message)}</p>
      <span class="actions"><button class="btn-xs" data-undone-msg="${esc(m.id)}">Not done</button><button class="btn-xs" data-del-msg="${esc(m.id)}">Delete</button></span></li>`).join('')}</ul></details>` : ''}
    <h3 class="msg-sub">Sign-ups <small>${signups.length + open.length + answered.length}</small></h3>
    <p class="a-hint">Everyone who left an email to stay connected. Send one short update when you have news (BCC, or a newsletter tool), and delete anyone who asks to be removed.</p>
    <div class="actions"><button class="btn-xs go" id="msg-copy" ${list.length ? '' : 'disabled'}>Copy all emails</button>
      <button class="btn-xs" id="msg-csv" ${list.length ? '' : 'disabled'}>Download list</button></div>
    ${signups.length ? `<details class="msg-fold"><summary>See email-only sign-ups (${signups.length})</summary><ul class="msg-rows">${signups.map(m => `<li><a href="mailto:${esc(m.email)}">${esc(m.email)}</a> ${msgMeta(m)}
      <span class="actions"><button class="btn-xs" data-del-msg="${esc(m.id)}">Delete</button></span></li>`).join('')}</ul></details>` : ''}
  </section>`;
}

function render() {
  const d = data;
  const usedInvites = d.invites.filter(i => i.used_at).length;
  root.innerHTML = `
    <div class="admin-bar">
      <label>City <select id="city">${d.cities.map(c => `<option value="${esc(c.id)}" ${c.id === d.city ? 'selected' : ''}>${esc(c.place || c.id)}</option>`).join('')}</select></label>
      <span class="muted" style="font:14px var(--font-label)">${d.db === 'memory' ? '⚠ Test mode: no database connected, changes are not saved' : ''}</span>
      <span class="actions">
        <button class="btn-xs go" id="open-report">City report</button>
        <button class="btn-xs" id="testing" aria-pressed="${isTesting()}">${isTesting() ? '✓ Not counting this browser' : 'Don’t count this browser'}</button>
        <button class="btn-xs" id="logout">Sign out</button>
      </span>
    </div>

    <h1 class="sr-only">Make It Stretch admin</h1>
    <nav class="counts" aria-label="Summary">
      <a class="count ${d.pending.length ? 'alert' : ''}" href="#review"><b>${d.pending.length}</b><span>Needs review</span></a>
      <a class="count ${d.overdue.length ? 'alert' : ''}" href="#overdue"><b>${d.overdue.length}</b><span>Overdue to re-confirm</span></a>
      <a class="count" href="#directory"><b>${d.approved.length}</b><span>Live listings</span></a>
      <a class="count" href="#invites"><b>${usedInvites}/${d.invites.length}</b><span>Invites used</span></a>
      ${(d.maintenance || []).some(m => m.status !== 'ok') ? `<a class="count alert" href="#updates"><b>${d.maintenance.filter(m => m.status !== 'ok').length}</b><span>Annual updates due</span></a>` : ''}
      <a class="count ${(d.community || []).some(r => r.status === 'pending') ? 'alert' : ''}" href="#community"><b>${(d.community || []).filter(r => r.status === 'pending').length}</b><span>Recipes to review</span></a>
      <a class="count ${toAnswer(d.messages).length ? 'alert' : ''}" href="#messages"><b>${toAnswer(d.messages).length}</b><span>Messages to answer</span></a>
      <a class="count ${d.reviews.some(r => r.status !== 'approved') ? 'alert' : ''}" href="#translations"><b>${d.reviews.filter(r => r.status === 'approved').length}/${d.reviews.length}</b><span>Languages reviewed</span></a>
    </nav>

    ${communityHtml(d.community)}
    ${messagesHtml(d.messages)}

    <section class="a-section" id="review" aria-labelledby="h-review">
      <h2 id="h-review">Needs review <small>${d.pending.length}</small></h2>
      <p class="a-hint">Nothing appears on the site until you approve it, including sign-ups from your invite links.</p>
      ${d.pending.length ? d.pending.map(p => `
        <article class="card">
          <div class="card-head"><h3>${esc(p.name)}</h3><span><span class="tag ${esc(p.source)}">${esc(SOURCE[p.source])}</span> <span class="muted" style="font:13px var(--font-label)">sent ${day(p.submitted_at)}</span></span></div>
          ${details(p)}
          <div class="actions">${btn('Approve', 'approve', p.id, 'go')}${btn('Edit', 'edit', p.id)}${btn('Reject', 'reject', p.id, 'warn')}</div>
        </article>`).join('') : '<p class="empty">All caught up. Nothing waiting.</p>'}
    </section>

    <section class="a-section" id="overdue" aria-labelledby="h-overdue">
      <h2 id="h-overdue">Overdue to re-confirm <small>${d.overdue.length}</small></h2>
      <p class="a-hint">Listings not confirmed in 6 months. Reach out, check the details, then mark confirmed (or edit/hide).</p>
      ${d.overdue.length ? `<ul class="row-list">${d.overdue.map(p => `
        <li><span><b>${esc(p.name)}</b><span class="sub">Last confirmed ${day(p.confirmed_at)} (${ago(p.confirmed_at)} days) · ${esc(p.contact_name || 'no contact name')}
          ${p.contact_email ? ` · <a href="mailto:${esc(p.contact_email)}?subject=${encodeURIComponent('Is your listing still correct?')}">${esc(p.contact_email)}</a>` : ''}${p.contact_phone ? ` · <a href="tel:${esc(p.contact_phone)}">${esc(p.contact_phone)}</a>` : ''}</span></span>
          <span class="actions">${btn('Mark confirmed', 'confirm', p.id, 'go')}${btn('Edit', 'edit', p.id)}${btn('Hide', 'hide', p.id, 'warn')}</span></li>`).join('')}</ul>`
        : '<p class="empty">Every listing is current.</p>'}
    </section>

    <section class="a-section" id="invites" aria-labelledby="h-invites">
      <h2 id="h-invites">Invite links <small>${d.invites.length}</small></h2>
      <p class="a-hint">Make a personal link for each organization, then paste it into your email. Their sign-up comes back to “Needs review.”</p>
      <form class="inline-form" id="invite-form">
        <input id="org" placeholder="Organization name, e.g. St. James Food Closet" aria-label="Organization name" required maxlength="200">
        <button class="btn-xs go" type="submit">Make invite link</button>
      </form>
      <div id="new-invite"></div>
      ${d.invites.length ? `<ul class="row-list">${d.invites.map(i => `
        <li><span><b>${esc(i.org_name)}</b><span class="sub">Made ${day(i.created_at)} · ${i.used_at ? `Signed up ${day(i.used_at)}${i.submission ? ` (${esc(i.submission.status)})` : ''}` : 'Not used yet'}</span></span>
          <span class="actions"><button class="btn-xs" data-copy="${esc(i.link)}">Copy link</button></span></li>`).join('')}</ul>`
        : '<p class="empty">No invites yet.</p>'}
    </section>

    <section class="a-section" id="directory" aria-labelledby="h-dir">
      <h2 id="h-dir">Directory <small>${d.approved.length} live</small></h2>
      <div class="actions" style="margin:8px 0 12px">${btn('+ Add a listing yourself', 'add', '')}
        <a class="btn-xs" href="/api/admin/directory.csv?city=${encodeURIComponent(d.city)}" download>Download the directory (CSV)</a></div>
      <p class="a-hint">Public listing details only (hours, walk-up or appointment, ID rules, languages, offers), for your own outreach. Contact details are never included. Other directories can also read the listings from the open data feed at /api/hsds.</p>
      ${d.approved.length ? `<ul class="row-list">${d.approved.map(p => `
        <li><span><b>${esc(p.name)}</b><span class="sub">${esc(KIND[p.kind])} · ${esc(p.zip || '')} · confirmed ${day(p.confirmed_at)}</span></span>
          <span class="actions">${btn('Edit', 'edit', p.id)}${btn('Hide', 'hide', p.id, 'warn')}</span></li>`).join('')}</ul>`
        : '<p class="empty">No live listings yet.</p>'}
      ${d.hidden.length ? `<details class="more-list"><summary>Hidden and rejected (${d.hidden.length})</summary><ul class="row-list">${d.hidden.map(p => `
        <li><span><b>${esc(p.name)}</b><span class="sub">${esc(p.status)} ${day(p.reviewed_at)}</span></span>
          <span class="actions">${btn('Put back on the site', 'restore', p.id)}</span></li>`).join('')}</ul></details>` : ''}
    </section>

    <section class="a-section" id="translations" aria-labelledby="h-tr">
      <h2 id="h-tr">Translations</h2>
      <p class="a-hint">Drafted translations are on the site now. Mark a language reviewed once a native speaker has checked it, especially allergy words and cooking steps.</p>
      <ul class="row-list">${d.reviews.map(r => `
        <li><span><b>${esc(LANG_NAME[r.lang] || r.lang)}</b>
          <span class="sub">${r.status === 'approved' ? `Reviewed by ${esc(r.reviewer || '—')} on ${day(r.reviewed_at)}` : 'Waiting for a native-speaker review'}</span></span>
          <span class="actions"><span class="status-pill ${r.status === 'approved' ? 'ok' : ''}">${r.status === 'approved' ? 'Reviewed' : 'Pending review'}</span>
          ${r.status === 'approved' ? `<button class="btn-xs" data-review="${esc(r.lang)}" data-to="pending">Undo</button>`
            : `<button class="btn-xs go" data-review="${esc(r.lang)}" data-to="approved">Mark reviewed…</button>`}</span></li>`).join('')}</ul>
    </section>

    <section class="a-section" id="updates" aria-labelledby="h-up">
      <h2 id="h-up">Annual updates</h2>
      <p class="a-hint">Facts the site depends on that go out of date. Each one shows when it was last updated and when it's next due. After an update, its date is changed in the code and the reminder resets.</p>
      <ul class="row-list">${(d.maintenance || []).map(m => `
        <li><span><b>${esc(m.title)}</b>
          <span class="sub">${esc(m.what)}</span>
          <span class="sub">Last updated or checked ${day(m.last + 'T12:00:00')} · next due ${day(m.due + 'T12:00:00')}</span>
          <span class="sub">How: ${esc(m.how)}</span></span>
          <span class="status-pill ${m.status === 'ok' ? 'ok' : ''}">${m.status === 'due' ? 'Due now' : m.status === 'soon' ? 'Due soon' : 'OK'}</span></li>`).join('')}</ul>
    </section>

    ${activityHtml(d.activity)}

    <dialog id="edit" aria-labelledby="edit-title"><form class="dialog-body" id="edit-form" method="dialog"></form></dialog>`;
  wire();
}

function wire() {
  root.querySelector('#city').onchange = e => { city = e.target.value; history.replaceState(null, '', '?city=' + city); load(); };
  root.querySelectorAll('[data-days]').forEach(b => b.addEventListener('click', () => { days = Number(b.dataset.days); load(); }));
  root.querySelector('#open-report').onclick = () => renderReport();
  root.querySelector('#testing').onclick = () => {
    try { isTesting() ? localStorage.removeItem('mis:test') : localStorage.setItem('mis:test', '1'); } catch { /* ignore */ }
    toast(isTesting() ? 'This browser’s visits won’t be counted' : 'This browser counts again');
    render();
  };
  root.querySelector('#logout').onclick = async () => { await api('/logout', {}); renderLogin(); };
  // Community recipes: approve, reject, take out of plans, or edit then approve.
  const commDo = async (id, body, ok) => {
    const r = await api(`/community/${id}`, body);
    toast(r.ok ? ok : r.error === 'name' ? 'A name can only use letters.' : r.error === 'unpriced' ? 'Can’t approve yet: its main foods aren’t priced.' : 'Couldn’t save that. Check the fields and try again.');
    if (r.ok) load();
  };
  root.querySelectorAll('[data-comm-act]').forEach(b => b.addEventListener('click', () => {
    const msg = { approve: 'Approved. It joins plans within 10 minutes.', reject: 'Not added. Nothing was posted.', remove: 'Taken out of plans.' }[b.dataset.commAct];
    if (b.dataset.commAct === 'remove' && !confirm('Take this recipe out of plans?')) return;
    commDo(b.dataset.id, { action: b.dataset.commAct }, msg);
  }));
  root.querySelectorAll('[data-comm-editopen]').forEach(b => b.addEventListener('click', () => {
    root.querySelector(`#edit-${b.dataset.commEditopen}`).hidden = false; root.querySelector(`#act-${b.dataset.commEditopen}`).hidden = true;
  }));
  root.querySelectorAll('[data-comm-cancel]').forEach(b => b.addEventListener('click', () => {
    root.querySelector(`#edit-${b.dataset.commCancel}`).hidden = true; root.querySelector(`#act-${b.dataset.commCancel}`).hidden = false;
  }));
  root.querySelectorAll('[data-comm-save]').forEach(b => b.addEventListener('click', () => {
    const box = root.querySelector(`#edit-${b.dataset.commSave}`);
    const fields = Object.fromEntries([...box.querySelectorAll('[data-f]')].map(el => [el.dataset.f, el.value]));
    commDo(b.dataset.commSave, { action: 'approve', fields }, 'Saved and approved. It joins plans within 10 minutes.');
  }));
  loadChecks();
  const msgDone = done => async b => {
    const r = await api(`/messages/${b.dataset.doneMsg || b.dataset.undoneMsg}/done`, { done });
    toast(r.ok ? (done ? 'Marked done' : 'Back on the list to answer') : 'Couldn’t save that. Try again.');
    if (r.ok) load();
  };
  root.querySelectorAll('[data-done-msg]').forEach(b => b.addEventListener('click', () => msgDone(true)(b)));
  root.querySelectorAll('[data-undone-msg]').forEach(b => b.addEventListener('click', () => msgDone(false)(b)));
  // Everyone's email, one per line, for BCC or a newsletter tool.
  root.querySelector('#msg-copy')?.addEventListener('click', async () => {
    const emails = [...new Set((data.messages || []).map(m => m.email))].join(', ');
    try { await navigator.clipboard.writeText(emails); toast(`Copied ${emails.split(', ').length} emails`); }
    catch { prompt('Copy these emails:', emails); }
  });
  // The list as a spreadsheet file (CSV): email, who they are, date, language, message, answered.
  root.querySelector('#msg-csv')?.addEventListener('click', () => {
    const cell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['Email', 'Who', 'Signed up', 'Language', 'Message', 'Answered'],
      ...(data.messages || []).map(m => [m.email, ROLE_NAME[m.role] || m.role, (m.created_at || '').slice(0, 10), m.lang, m.message || '', (m.done_at || '').slice(0, 10)])];
    const blob = new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `make-it-stretch-sign-ups-${new Date().toISOString().slice(0, 10)}.csv` });
    document.body.append(a); a.click(); a.remove();
  });
  root.querySelectorAll('[data-del-msg]').forEach(b => b.addEventListener('click', async () => {
    if (!confirm('Delete this message? This can’t be undone.')) return;
    const r = await api(`/messages/${b.dataset.delMsg}/delete`, {});
    toast(r.ok ? 'Message deleted' : 'Couldn’t delete it. Try again.');
    if (r.ok) load();
  }));

  root.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', async () => {
    const { act, id } = b.dataset;
    if (act === 'edit' || act === 'add') return openEdit(act === 'add' ? null : findP(id));
    if (act === 'reject' && !confirm('Reject this sign-up? It won’t appear on the site. You can restore it later.')) return;
    if (act === 'hide' && !confirm('Hide this listing from the site? You can put it back later.')) return;
    const r = await api('/providers/' + id, { action: act });
    if (!r.ok) return toast('That didn’t save. Try again.');
    toast({ approve: 'Approved: it’s on the site now', reject: 'Rejected', hide: 'Hidden from the site', restore: 'Back on the site', confirm: 'Marked confirmed for another 6 months' }[act]);
    load();
  }));

  root.querySelector('#invite-form').onsubmit = async e => {
    e.preventDefault();
    const org = root.querySelector('#org').value.trim();
    const r = await api('/invites', { org_name: org });
    if (!r.ok) return toast('Couldn’t make the link.');
    const email = `Hi ${org} team,\n\nI run Make It Stretch, a free tool that helps ${city === 'national' ? 'local' : (data.cities || []).find(c => c.id === city)?.place || 'local'} residents plan groceries on a tight budget and find free food nearby. We'd love to list ${org} so people can find you.\n\nIt takes about 3 minutes: ${r.link}\n\nWe review every listing before it goes live, and your contact details are never shown publicly.\n\nThank you!`;
    await load();
    const box = root.querySelector('#new-invite');
    box.innerHTML = `<div class="card"><b>Link for ${esc(org)}</b>
      <div class="linkbox"><input readonly value="${esc(r.link)}" aria-label="Invite link"><button class="btn-xs go" data-copy="${esc(r.link)}">Copy link</button></div>
      <p class="a-hint" style="margin-top:10px">Or copy a ready-to-send email:</p>
      <div class="linkbox"><textarea readonly rows="7" style="flex:1;font:14px var(--font-body);padding:8px;border:1.5px solid var(--rule);border-radius:8px" aria-label="Email text">${esc(email)}</textarea></div>
      <div class="actions" style="margin-top:8px"><button class="btn-xs" data-copy="${esc(email)}">Copy email text</button></div></div>`;
    wireCopy(box);
    box.querySelector('input').select();
  };
  wireCopy(root);

  root.querySelectorAll('[data-review]').forEach(b => b.addEventListener('click', async () => {
    let reviewer = null;
    if (b.dataset.to === 'approved') {
      reviewer = prompt(`Who reviewed the ${LANG_NAME[b.dataset.review]} translation?`);
      if (!reviewer) return;
    }
    const r = await api('/reviews/' + b.dataset.review, { status: b.dataset.to, reviewer });
    r.ok ? (toast(b.dataset.to === 'approved' ? 'Marked reviewed' : 'Set back to pending'), load()) : toast('That didn’t save.');
  }));
}

function wireCopy(scope) {
  scope.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); toast('Copied'); }
    catch { toast('Select the text and copy it'); }
  }));
}

// ── Activity (Phase 4). The operator's private view: every zip and number shown.
const money = n => '$' + Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 0 });
const pct = (n, d) => (d ? Math.round((n / d) * 100) + '%' : '—');
const STORE_KIND = { full: 'Supermarket, super store or large grocery', grocery: 'Medium or small grocery', market: 'Farmers market' };
const PRETTY = {
  step: { budget: 'Budget', days: 'How long', people: 'People', zip: 'Zip', prefs: 'Preferences' },
  store: { full: 'Grocery store', dollar: 'Dollar store', corner: 'Corner store' },
  group: { cultural: 'Culture or religion', medical: 'Health', practical: 'Other reasons', unsaid: 'Reason not given' },
  cantStep: { picked: 'Picked foods they won’t use', none: 'Said everything works', skipped: 'Skipped the question', not_asked: 'Not asked (before Nov 17)' },
  how: { save: 'Saved on phone', text: 'Texted', email: 'Emailed', copy: 'Link copied' },
  source: {
    saved: 'Came back to a plan saved on their phone', returned: 'Came back to a plan still open in their browser (6+ hours later)',
    shared: 'Opened a texted, emailed or copied plan link (the sender or whoever got it)', reload: 'Reloaded the page (not a return)',
    link: 'Opened some other plan link (before Nov 24 this also counted reloads and shares)',
  },
};
const table = (rows, head = ['', 'Count'], fmt = v => v) => rows.length
  ? `<table class="act-table"><thead><tr>${head.map(h => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(([k, v]) => `<tr><td>${esc(fmt(k))}</td><td>${esc(v)}</td></tr>`).join('')}</tbody></table>`
  : '<p class="empty">None yet.</p>';

// ── Recent visits (owner request, Nov 21 2026, laid out like the food.getdealtin.com dashboard) ──
// One row per visit, newest first, in Austin time. Private to this page: only what the site records.
const dayFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit' });
function recentHtml(visits) {
  const row = v => `<tr><td class="v-when">${esc(dayFmt.format(new Date(v.at)))}<br>${esc(timeFmt.format(new Date(v.at)))}</td><td>${esc(v.city || '—')}</td><td>${esc(v.zip || '—')}</td>
    <td class="v-num">${esc(v.events)}</td><td class="v-made">${v.made === 'plan' ? '✓' : v.made === 'box' ? 'Box' : ''}</td></tr>`;
  return `<h3 class="visits-title">Recent visits <small>is anyone using it?</small></h3>
    <p class="a-hint">Each row is one visit, newest first, in Austin time. — = they didn't enter a ZIP. Plan: ✓ = made a grocery plan, Box = made meals from a food box.</p>
    ${visits.length ? `<div class="visits-wrap"><table class="visits-table"><thead><tr><th scope="col">When</th><th scope="col">City</th><th scope="col">ZIP</th><th scope="col" class="v-num">Events</th><th scope="col" class="v-made">Plan</th></tr></thead>
      <tbody>${visits.map(row).join('')}</tbody></table></div>`
      : '<p class="empty">No visits in this range yet.</p>'}`;
}

function activityHtml(a) {
  const head = `<h2 id="h-act">Activity <small>last ${days} days</small></h2>
    <div class="actions" role="group" aria-label="Date range" style="margin:8px 0 14px">${[7, 30, 90, 365].map(n =>
      `<button class="btn-xs ${n === days ? 'go' : ''}" data-days="${n}" aria-pressed="${n === days}">${n === 365 ? '1 year' : n + ' days'}</button>`).join('')}</div>`;
  if (!a?.available) return `<section class="a-section" id="activity" aria-labelledby="h-act">${head}
    <p class="empty">${a?.error ? 'Couldn’t load activity. Check the database connection.' : 'No activity yet.'}</p></section>`;
  if (!a.events) return `<section class="a-section" id="activity" aria-labelledby="h-act">${head}<p class="empty">No activity in this range yet.</p></section>`;
  const steps = a.steps.map(([s, n]) => [s, `${n} (${pct(n, a.visits)} of page loads)`]);
  const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
  // Unique visitors (Nov 28 2026): counted per browser from a "last visit" date kept on the phone.
  const v = a.visitors || { today: {}, month: {}, per_day: [] };
  const monthName = v.month.month ? new Date(v.month.month + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' }) : 'this month';
  const sinceText = v.since ? new Date(v.since + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : null;
  const perDay = (v.per_day || []).map(([d, loads, uniq, fresh]) => [
    new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }),
    loads, v.since && d >= v.since ? uniq : '—', v.since && d >= v.since ? fresh : '—']);
  const cu = a.cant_use;
  return `<section class="a-section" id="activity" aria-labelledby="h-act">${head}
    ${recentHtml(a.recent_visits || [])}
    <div class="counts">
      <div class="count"><b>${v.page_loads ?? a.visits}</b><span>Page loads</span></div>
      <div class="count"><b>${v.since ? v.today.unique : '—'}</b><span>Unique visitors today${v.since ? ` (${v.today.new} new this month · ${v.today.returning} returning)` : ''}</span></div>
      <div class="count"><b>${v.since ? v.month.unique : '—'}</b><span>Unique visitors in ${esc(monthName)}</span></div>
      <div class="count"><b>${a.plans}</b><span>Grocery plans built</span></div>
      <div class="count"><b>${a.boxes}</b><span>Food boxes</span></div>
      <div class="count"><b>${money(a.budget_total)}</b><span>Grocery dollars planned</span></div>
      <div class="count"><b>${money(a.box_value_total)}</b><span>Food-box value (store prices)</span></div>
      <div class="count"><b>${a.came_back?.count ?? 0}</b><span>Came back to their plan${a.came_back?.median_days != null ? ` (typically ${a.came_back.median_days} day${a.came_back.median_days === 1 ? '' : 's'} later)` : ''}</span></div>
    </div>
    <div class="act-grid">
      <div><h3>Visitors per day</h3>
        <p class="a-hint">${sinceText ? `Unique visitors counted since ${sinceText}: each phone or browser once a day, however often it reloads. Opening the site in an app (like Threads) and later in Safari counts twice. iPhones forget the note after about a week away, so returning visitors can show as new.` : 'Unique visitors start counting with the next visit.'}${v.since && v.today.unique ? ` Today: ${plural(v.today.unique, 'unique visitor')}, ${plural(a.plans_today, 'plan or box', 'plans or boxes')} (${pct(a.plans_today, v.today.unique)}).` : ''}${v.automated ? ` ${plural(v.automated, 'automated page load')} (run by a program, not a person) left out of visitors.` : ''}${v.old_code != null ? ` ${plural(v.old_code, 'page load')} from an old saved copy of the site.` : ''}</p>
        ${table(perDay, ['Day (Central)', 'Page loads', 'Unique visitors', 'New this month'])}</div>
      <div><h3>Where people stop</h3>${table(steps, ['Question finished', 'Visits'], k => PRETTY.step[k] || k)}</div>
      <div><h3>Budget pressure</h3>${table([
        ['Under $6.22/person/day (below the average SNAP benefit)', a.pressure.under_snap],
        ['$6.22–$8.44 (between SNAP and the Thrifty Food Plan)', a.pressure.snap_to_tfp],
        ['$8.44 or more (at or above the Thrifty Food Plan, Sept 2026)', a.pressure.over_tfp]], ['Per person per day', 'Plans'])}</div>
      <div><h3>Shortfall routing</h3>${table([
        ['Plans below the SNAP benchmark', a.shortfall.sessions],
        ['…then tapped SNAP or WIC', a.shortfall.routed_benefits],
        ['…then tapped food bank or 2-1-1', a.shortfall.routed_food]], ['', 'Visits'])}
        <p class="a-hint">Taps on a link, not applications: the tool can't see who applies.</p></div>
      <div><h3>Top zips</h3>${table(a.zips, ['Zip', 'Plans, boxes or zip added'])}</div>
      <div><h3>Where people shop</h3>${table(Object.entries(a.store), ['Store type', 'Plans'], k => PRETTY.store[k] || k)}
        <h4>By zip</h4>${table(a.store_by_zip, ['Zip · store', 'Plans'], k => k.replace(/ · (full|dollar|corner)$/, (m, x) => ' · ' + PRETTY.store[x]))}</div>
      <div><h3>Can't use from food boxes</h3>
        <p class="a-hint">${cu.reports} reports out of ${cu.box_items} box items (${pct(cu.reports, cu.box_items)}). Recipient-reported; a proxy for Food Plan Goal 4, not a storage percentage.</p>
        ${cu.step ? `<h4>“Anything you won’t use?”</h4>${table(Object.entries(cu.step), ['Answer', 'Boxes'], k => PRETTY.cantStep[k] || k)}` : ''}
        ${table(Object.entries(cu.by_group), ['Reason group', 'Reports'], k => PRETTY.group[k] || k)}
        <h4>By reason</h4>${table(cu.by_reason, ['Reason', 'Reports'], reasonName)}
        <h4>By item</h4>${table(cu.by_item, ['Item', 'Reports'], boxFoodName)}
        ${cu.by_typed?.length ? `<h4>Typed in</h4>${table(cu.by_typed, ['Food (as typed)', 'Reports'])}` : ''}</div>
      <div><h3>Other needs (after the plan)</h3>
        <p class="a-hint">Taps on "Need help with anything else?". Nobody is contacted.</p>
        ${table(Object.entries(a.needs || {}), ['Need', 'Taps'], k => label('need_', k))}</div>
      <div><h3>Foods not on our list</h3>
        <p class="a-hint">Typed in on the food-box screen. Candidates for new foods and recipes.</p>
        ${table(a.unlisted || [], ['Food (as typed)', 'Boxes'])}</div>
      <div><h3>Dietary needs</h3>${table(a.avoid, ['Can’t eat', 'Plans and boxes'], avoidName)}
        <h4>Food style</h4>${table(a.cuisine, ['Cuisine', 'Plans'], k => label('cuisine_', k))}</div>
      <div><h3>Help and food sites tapped</h3>${table(a.help, ['Help link, food site or store', 'Taps'])}</div>
      ${a.store_taps ? `<div><h3>Stores people looked up</h3>
        <p class="a-hint">Taps on Directions or the bus planner in Where to shop (${a.store_taps.taps} since Nov 22). The kind of store and about how far from the center of the person's ZIP code, never who.</p>
        ${table(Object.entries(a.store_taps.by_kind), ['Kind of store', 'Taps'], k => STORE_KIND[k] || k)}
        <h4>How far</h4>${table(a.store_taps.by_distance, ['Distance', 'Taps'])}</div>` : ''}
      ${a.access ? `<div><h3>How far plans are from a full grocery store</h3>
        <p class="a-hint">From each plan's ZIP code: miles from its center to the nearest supermarket, super store or large grocery that takes SNAP (USDA list, as of ${esc(a.store_mix_as_of ? new Date(a.store_mix_as_of + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '')}). ${a.access.plans} plans with a ZIP code.</p>
        ${table(a.access.by_distance.map(([b, n, low]) => [b, `${n} (${low} below SNAP${n ? `, ${pct(low, n)}` : ''})`]), ['Nearest full grocery', 'Plans'])}
        <h4>Stores that take SNAP inside those ${a.access.zips} ZIP codes</h4>${table([
          ['Supermarkets, super stores, large groceries', a.access.mix.full], ['Medium and small groceries', a.access.mix.other_grocery],
          ['Farmers markets', a.access.mix.markets], ['Convenience stores', a.access.mix.convenience],
          ['Dollar stores, pharmacies and other (USDA “combination”)', a.access.mix.dollar_or_other]], ['Kind', 'Stores'])}</div>` : ''}
      <div><h3>Meals in plans</h3>
        <p class="a-hint">How many plans included each meal${a.plans_with_meals < a.plans ? ` (plans made since Nov 22: ${a.plans_with_meals} of ${a.plans})` : ''}.</p>
        ${table(a.meals_in_plans || [], ['Meal', 'Plans'])}</div>
      <div><h3>Foods on shopping lists</h3>${table(a.foods_on_lists || [], ['Food', 'Plans'])}</div>
      <div><h3>Swaps</h3><p class="a-hint">The meal people swapped away from → the one they chose.</p>${table(a.swaps || [], ['Swap', 'Times'])}</div>
      <div><h3>Websites that sent visitors</h3><p class="a-hint">The site's name only, when there was one. Most visits come from apps, texts or typed links, which don't send one.</p>${table(a.referrers || [], ['Website', 'Visits'])}</div>
      <div><h3>Languages</h3>${table(Object.entries(a.languages), ['Language', 'Visits'])}
        <h4>Plans kept</h4>${table(Object.entries(a.kept), ['How', 'Count'], k => PRETTY.how[k] || k)}
        <h4>Plans opened again</h4>${table(Object.entries(a.returns), ['How', 'Count'], k => PRETTY.source[k] || k)}
        <p class="a-hint">"Came back" counts only the first two rows. Nothing here identifies anyone: a tab keeps its own note of the plan it showed until the tab is closed.</p></div>
    </div>
  </section>`;
}

// ── "Don't count this browser": test visits are never sent (the main site checks this flag) ──
function isTesting() { try { return localStorage.getItem('mis:test') === '1'; } catch { return false; } }

// ── City report (Phase 5): aggregated, small groups hidden ──
const iso = d => d.toISOString().slice(0, 10);
let repFrom = iso(new Date(Date.now() - 90 * 864e5)), repTo = iso(new Date());

async function renderReport() {
  root.innerHTML = '<p class="muted">Building report…</p>';
  const q = `?city=${encodeURIComponent(city)}&from=${repFrom}&to=${repTo}`;
  const r = await fetch('/api/admin/report' + q).then(x => x.json()).catch(() => null);
  if (!r || r.ok === false) { root.innerHTML = '<p class="error">Couldn’t build the report.</p><button class="btn-xs" id="back">Back</button>'; root.querySelector('#back').onclick = load; return; }
  const cell = v => (v === null || v === undefined ? `<span class="hidden-cell" title="Fewer than ${r.k} people">&lt;${r.k}</span>` : esc(v));
  const tbl = t => `<div class="rep-table${t.indicator ? ' is-indicator' : ''}">${t.indicator ? `<p class="rep-indicator">${esc(t.indicator)}</p>` : ''}<h3>${esc(t.title)}</h3>${t.rows.length
    ? `<table class="act-table"><thead><tr>${t.head.map(h => `<th scope="col">${h ? esc(h) : '<span class="sr-only">Measure</span>'}</th>`).join('')}</tr></thead><tbody>${t.rows.map(([l, v]) => `<tr><td>${esc(l)}</td><td>${cell(v)}</td></tr>`).join('')}</tbody></table>`
    : '<p class="empty">No data in this range.</p>'}${t.note ? `<p class="a-hint">${esc(t.note)}</p>` : ''}</div>`;
  root.innerHTML = `
    <div class="admin-bar no-print">
      <button class="btn-xs" id="back">← Back to admin</button>
      <form class="actions" id="range">
        <label>From <input type="date" id="from" value="${repFrom}"></label>
        <label>To <input type="date" id="to" value="${repTo}"></label>
        <button class="btn-xs go" type="submit">Update</button>
      </form>
      <span class="actions">
        <button class="btn-xs" id="print">Print or save as PDF</button>
        <a class="btn-xs" href="/api/admin/report.csv${q}" download>Download CSV</a>
      </span>
    </div>
    <article class="report">
      <p class="eyebrow">Make It Stretch · ${esc(r.city)}</p>
      <h1>${esc(r.title || 'Food access report')}</h1>
      <p class="muted">${esc(r.from)} to ${esc(r.to)} · aggregated · any number under ${r.k} people is hidden (shown as &lt;${r.k})</p>
      <section class="rep-section"><h2>Overview</h2>${tbl({ title: 'At a glance', head: ['', 'Count'], rows: r.overview })}</section>
      ${r.sections.map(sec => `<section class="rep-section"><h2>${esc(sec.goal)}</h2><p>${esc(sec.intro)}</p><div class="rep-grid">${sec.tables.map(tbl).join('')}</div></section>`).join('')}
      <section class="rep-section"><h2>How to read these numbers</h2><ul>${r.limits.map(l => `<li>${esc(l)}</li>`).join('')}</ul></section>
      <p class="muted rep-foot">Generated ${esc(new Date(r.generated_at).toLocaleString('en-US'))}.</p>
    </article>`;
  root.querySelector('#back').onclick = load;
  root.querySelector('#print').onclick = () => window.print();
  root.querySelector('#range').onsubmit = e => { e.preventDefault(); repFrom = root.querySelector('#from').value || repFrom; repTo = root.querySelector('#to').value || repTo; renderReport(); };
}

const findP = id => [...data.pending, ...data.overdue, ...data.approved, ...data.hidden].find(p => p.id === id);

function openEdit(p) {
  const dlg = root.querySelector('#edit'), f = root.querySelector('#edit-form');
  const v = k => esc(p?.[k] ?? '');
  const sel = (name, map, cur) => `<select name="${name}"><option value="">—</option>${Object.entries(map).map(([k, l]) => `<option value="${k}" ${cur === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const checks = (name, map, cur = []) => Object.entries(map).map(([k, l]) => `<label style="display:inline-flex;gap:4px;margin-right:10px;font-weight:400"><input type="checkbox" name="${name}" value="${k}" ${cur.includes(k) ? 'checked' : ''} style="width:auto">${esc(l)}</label>`).join('');
  f.innerHTML = `
    <button type="button" class="btn btn-ghost dialog-close" id="x">Close</button>
    <h2 id="edit-title">${p ? 'Edit listing' : 'Add a listing'}</h2>
    <div class="edit-grid">
      <div class="wide"><label>Name<input name="name" value="${v('name')}" required maxlength="200"></label></div>
      <div><label>Type ${sel('kind', KIND, p?.kind)}</label></div>
      <div><label>Zip<input name="zip" value="${v('zip')}" inputmode="numeric" maxlength="5"></label></div>
      <div class="wide"><label>Address<input name="address" value="${v('address')}" maxlength="300"></label></div>
      <div><label>City<input name="city" value="${v('city')}" maxlength="100"></label></div>
      <div class="wide"><label>Hours<input name="hours" value="${v('hours')}" maxlength="500"></label></div>
      <div><label>How to get food ${sel('access', ACCESS, p?.access)}</label></div>
      <div><label>ID required ${sel('id_required', { yes: 'Yes', no: 'No' }, p?.id_required === true ? 'yes' : p?.id_required === false ? 'no' : '')}</label></div>
      <div><label>Phone<input name="phone" value="${v('phone')}" maxlength="40"></label></div>
      <div><label>Website<input name="website" value="${v('website')}" maxlength="300"></label></div>
      <div class="wide"><label>Offers</label>${checks('offers', OFFER, p?.offers)}</div>
      <div class="wide"><label>Languages spoken</label>${checks('languages', LANG, p?.languages)}</div>
      <div class="wide"><label>About (public)<textarea name="description" rows="2" maxlength="1000">${v('description')}</textarea></label></div>
      <div><label>Contact name (private)<input name="contact_name" value="${v('contact_name')}"></label></div>
      <div><label>Contact email (private)<input name="contact_email" value="${v('contact_email')}" type="email"></label></div>
      <div><label>Contact phone (private)<input name="contact_phone" value="${v('contact_phone')}"></label></div>
      <div class="wide"><label>Your note (private)<textarea name="admin_note" rows="2" maxlength="1000">${v('admin_note')}</textarea></label></div>
    </div>
    <p class="error" id="edit-err" role="alert"></p>
    <div class="actions"><button class="btn-xs go" type="submit">${p ? 'Save changes' : 'Add to the site'}</button></div>`;
  f.querySelector('#x').onclick = () => dlg.close();
  f.onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(f);
    const fields = Object.fromEntries([...fd.entries()].filter(([k]) => k !== 'offers' && k !== 'languages'));
    fields.offers = fd.getAll('offers'); fields.languages = fd.getAll('languages');
    const r = p ? await api('/providers/' + p.id, { action: 'edit', fields }) : await api('/providers', { fields });
    if (!r.ok) {
      f.querySelector('#edit-err').textContent = { name: 'Name is required.', kind: 'Pick a type.', zip: 'Zip must be 5 digits.', contact: 'Add a contact email or phone.' }[r.error] || 'That didn’t save.';
      return;
    }
    dlg.close(); toast(p ? 'Saved' : 'Added to the site'); load();
  };
  dlg.showModal();
}

load();
