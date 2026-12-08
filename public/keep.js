// "Keep this plan", with no account and nothing stored on our server.
//   • Link:   the plan's inputs are packed into the URL after "#". Browsers never
//             send that part to the server, and the engine is deterministic, so the
//             link rebuilds the exact same plan.
//   • Phone:  the same packed state in this browser's localStorage (opt-in only).
//   • Text / email: opens the person's own app with the list filled in.
// Pure functions here; app.js wires them to the page.

import { BOX_GROUPS, cleanFoodWord } from '../engine/box.js';

const ALLOWED = {
  leftover: ['yes', 'sometimes', 'no'],
  store: ['full', 'dollar', 'corner'],
  cuisine: ['american', 'latin', 'asian', 'southern', 'mediterranean'],
  avoid: ['gluten', 'dairy', 'meat', 'pork', 'eggs', 'peanuts', 'fish', 'halal', 'kosher', 'diabetic', 'low_sodium'],
  have: ['rice', 'beans', 'oats', 'eggs', 'potatoes', 'bread', 'pasta', 'oil'],
  boxItems: BOX_GROUPS.flatMap(g => g.items),
};
const pick = (v, key) => (Array.isArray(v) ? v : []).filter(x => ALLOWED[key].includes(x));
const one = (v, key, dflt) => (ALLOWED[key].includes(v) ? v : dflt);

// ── Packing ─────────────────────────────────────────────────────
export function encodeState(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = '';
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeState(str) {
  try {
    const bin = atob(String(str).replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))));
  } catch { return null; }
}

/** answers + swaps + checkmarks → compact object. */
export function packPlan(a, { swaps = [], checked = [] } = {}) {
  return {
    v: 1, t: 'p', b: a.budget, d: a.days, p: a.people, z: a.zip || undefined,
    l: a.leftover, s: a.store, c: a.cuisine, a: a.avoid, h: a.have,
    w: swaps.length ? swaps : undefined, k: checked.length ? checked : undefined,
    f: a.list === 'short' ? 's' : undefined,
    // Variety across plans (Nov 19 2026): x = the draw among equally good meals, y = meals from the last saved
    // plan that went to the back of each tie. Both are needed so the plan opens the same anywhere, any time.
    x: Number.isInteger(a.seed) ? a.seed : undefined,
    y: a.recent?.length ? a.recent : undefined,
  };
}

/** Untrusted input (a link anyone could edit) → safe answers, or null. */
export function unpackPlan(o) {
  if (!o || o.t !== 'p') return null;
  const budget = Number(o.b), days = Number(o.d), people = Number(o.p);
  if (!(budget >= 1 && budget <= 9999) || !(days >= 1 && days <= 31) || !(people >= 1 && people <= 20)) return null;
  return {
    answers: {
      budget, days, people, zip: /^\d{5}$/.test(o.z || '') ? o.z : null,
      leftover: one(o.l, 'leftover', 'sometimes'), store: one(o.s, 'store', 'full'),
      cuisine: pick(o.c, 'cuisine'), avoid: pick(o.a, 'avoid'), have: pick(o.h, 'have'),
      list: o.f === 's' ? 'short' : 'full',
      // No x (links from before Nov 19): no draw, the plan as it was made then.
      ...(Number.isInteger(o.x) && o.x >= 0 && o.x < 2 ** 31 ? { seed: o.x } : {}),
      ...(Array.isArray(o.y) && o.y.length ? { recent: o.y.filter(n => Number.isInteger(n) && n > 0 && n < 100000).slice(0, 30) } : {}),
    },
    // "w-d-slot" = a meal's 1st alternative (all links before Dec 8 2026); "w-d-slot:2" / ":3" its 2nd and 3rd.
    swaps: (Array.isArray(o.w) ? o.w : []).filter(k => /^\d{1,2}-\d-(breakfast|lunch|dinner)(:[2-9])?$/.test(k)),
    checked: (Array.isArray(o.k) ? o.k : []).filter(k => /^[a-z]{2,20}(\.\d{1,2})?$/.test(k)), // week 2+ items: id.week
  };
}

/**
 * A food box as the page holds it, and what a box link or saved box keeps.
 * @typedef {object} BoxState
 * @property {string[]} items   food ids picked from the box list ('rice', 'drybeans', ...)
 * @property {string[]} avoid   foods to leave out and diets ('peanuts', 'halal', ...)
 * @property {string[]} other   foods typed in that aren't on the list (cleaned: letters only, at most 5)
 * @property {Array<{id?:string, word?:string, reason:?string}>} cant  foods the person won't use; reasons
 *   are counted but never kept in links
 * @property {?string} zip      the box's ZIP code (asked first since Nov 19 2026), or null if skipped
 */

/** @param {BoxState} b */
export const packBox = b => ({ v: 1, t: 'b', i: b.items, a: b.avoid.length ? b.avoid : undefined, o: b.other?.length ? b.other : undefined,
  z: /^\d{5}$/.test(b.zip || '') ? b.zip : undefined, // z: the box's ZIP code (asked first since Nov 19)
  u: b.cant?.some(c => c.id) ? b.cant.filter(c => c.id).map(c => c.id) : undefined, // u: foods left out ("won't use")
  uw: b.cant?.some(c => c.word) ? b.cant.filter(c => c.word).map(c => c.word) : undefined }); // uw: same, typed

export function unpackBox(o) {
  if (!o || o.t !== 'b') return null;
  const items = pick(o.i, 'boxItems');
  const other = (Array.isArray(o.o) ? o.o : []).map(cleanFoodWord).filter(Boolean).slice(0, 5);
  const cant = [...pick(o.u, 'boxItems').filter(id => items.includes(id)).map(id => ({ id, reason: null })),
    ...[...new Set((Array.isArray(o.uw) ? o.uw : []).map(cleanFoodWord).filter(Boolean))].slice(0, 5).map(word => ({ word, reason: null }))];
  const zip = /^\d{5}$/.test(String(o.z || '')) ? String(o.z) : null;
  return items.length || other.length ? { items, avoid: pick(o.a, 'avoid'), other, cant, zip } : null;
}

/** "#p=…" / "#b=…" → { kind, state } or null. */
export function readHash(hash) {
  const m = /^#([pb])=([A-Za-z0-9_-]+)$/.exec(hash || '');
  if (!m) return null;
  const raw = decodeState(m[2]);
  const state = m[1] === 'p' ? unpackPlan(raw) : unpackBox(raw);
  return state ? { kind: m[1] === 'p' ? 'plan' : 'box', state } : null;
}

export const planHash = packed => '#p=' + encodeState(packed);

/**
 * What a page load that opens a plan or box link is (owner request, Nov 24 2026: count returns honestly).
 * Nothing here identifies a person. `seen` is this browser tab's own note of the last plan it showed
 * ({ h: hash, at: ms }, kept in sessionStorage, which the browser clears when the tab is closed).
 *   reload   the same plan in the same tab, less than RETURN_HOURS since it was last shown (not a return)
 *   returned the same plan in the same tab, RETURN_HOURS or more later (someone came back to it)
 *   shared   a link made by Text, Email or Copy link (?via=share): the person who sent it or whoever got it
 *   link     any other plan link (typed, bookmarked, or made before Nov 24 2026)
 * Reopening from "Saved on this phone" is recorded separately as 'saved'.
 */
export const RETURN_HOURS = 6;
export function classifyOpen({ hash, seen, viaShare = false, now = Date.now() }) {
  if (seen && seen.h === hash && Number.isFinite(seen.at)) {
    const hours = (now - seen.at) / 36e5;
    return hours >= RETURN_HOURS ? { source: 'returned', days: Math.floor(hours / 24) } : { source: 'reload' };
  }
  return { source: viaShare ? 'shared' : 'link' };
}
/**
 * Unique visitors (owner request, Nov 28 2026: "I need to be able to discern unique visits").
 * This browser keeps one note, the date of its last visit ({ d: 'YYYY-MM-DD' }, the visitor's own calendar
 * day). No id: the note never leaves the phone. Each page load reports only what kind of load it is:
 *   new        first visit this month on this browser (also the first today)
 *   returning  first visit today, but this browser already visited earlier this month
 *   repeat     this browser already visited today (a reload or a second visit)
 * So unique visitors on a day = new + returning, and in a month = the month's "new" loads.
 */
export const localDay = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
export function visitKind(seen, now = new Date()) {
  const day = localDay(now);
  const last = seen && typeof seen.d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(seen.d) ? seen.d : null;
  if (last === day) return { kind: 'repeat', next: { d: day } };
  return { kind: last && last.slice(0, 7) === day.slice(0, 7) ? 'returning' : 'new', next: { d: day } };
}
/** Whole days between a saved plan's date and now (never negative). */
export const daysSince = (at, now = Date.now()) => Math.max(0, Math.floor((now - (Number(at) || now)) / 864e5));
export const boxHash = packed => '#b=' + encodeState(packed);

// ── Text for "Text it to me" / "Email it to me" ─────────────────
const money = n => Number(n).toFixed(2);

/** Shopping list (+ week 1 meals for email) as plain text. */
export function planText({ title, shopping, weeks, choice = {}, total, url, labels, full = false, titleOf = r => r.title, dayOf = d => d, extras = '' }) {
  const lines = [title, '', `${labels.list} ($${money(total)})`];
  for (const g of shopping) {
    if (g.head) lines.push('', g.head);
    for (const i of g.items) lines.push(`☐ ${i.label} ×${i.qty}  $${money(i.subtotal)}`);
  }
  if (extras) lines.push('', extras); // seasonings the meals use, not in the total
  if (full && weeks.length) {
    lines.push('', labels.week1);
    weeks[0].forEach((d, di) => {
      if (d.leftover) { lines.push(`${dayOf(d.dayName)}: ${labels.leftover}`); return; }
      if (d.uncovered) { lines.push(`${dayOf(d.dayName)}: ${labels.uncovered || ''}`); return; }
      const meals = ['breakfast', 'lunch', 'dinner'].map(sl => d[sl][choice[`0-${di}-${sl}`] || 0]).filter(Boolean).map(titleOf);
      lines.push(`${dayOf(d.dayName)}: ${meals.join(' · ')}`);
    });
  }
  lines.push('', `${labels.link} ${url}`);
  return lines.join('\n');
}

export function boxText({ title, matches, url, labels, titleOf = r => r.title, ingOf = w => w }) {
  const lines = [title, ''];
  for (const m of matches) lines.push(`• ${titleOf(m.recipe)}${m.missing.length ? ` (${labels.need}: ${m.missing.map(ingOf).join(', ')})` : ''}`);
  lines.push('', `${labels.link} ${url}`);
  return lines.join('\n');
}

// iOS and Android both accept "sms:?&body=".
export const smsHref = body => 'sms:?&body=' + encodeURIComponent(body);
export const mailHref = (subject, body) => 'mailto:?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);

// ── Saved plans on this phone: a list, newest first ─────────────
// Entry: { id, kind: 'plan'|'box', hash, title, detail, at }. Capped so storage stays small;
// past the cap the oldest entry drops off (the page says so).
export const SAVED_MAX = 12;

export function savedList(st, key) {
  const v = st.get(key);
  if (Array.isArray(v)) return v.filter(e => e && typeof e.hash === 'string' && e.id);
  // Carry over the earlier one-slot format ({ hash, title, at }).
  if (v && typeof v.hash === 'string') {
    const list = [{ id: 'm' + (v.at || 0), kind: v.hash.startsWith('#b=') ? 'box' : 'plan', hash: v.hash, title: v.title || '', detail: '', at: v.at || 0 }];
    st.set(key, list);
    return list;
  }
  return [];
}

/** Adds to the top of the list. Returns { id, dropped } (dropped = how many old entries fell off), or null if storage failed. */
export function addSaved(st, key, entry, now = Date.now()) {
  const id = 's' + now.toString(36) + Math.random().toString(36).slice(2, 6);
  const list = [{ id, at: now, ...entry }, ...savedList(st, key)];
  const kept = list.slice(0, SAVED_MAX);
  return st.set(key, kept) ? { id, dropped: list.length - kept.length } : null;
}

export function updateSaved(st, key, id, patch) {
  const list = savedList(st, key);
  const i = list.findIndex(e => e.id === id);
  if (i < 0) return false;
  list[i] = { ...list[i], ...patch };
  return st.set(key, list);
}

export function removeSaved(st, key, id) {
  const list = savedList(st, key).filter(e => e.id !== id);
  return list.length ? st.set(key, list) : (st.del(key), true);
}

export const findSaved = (st, key, id) => savedList(st, key).find(e => e.id === id) || null;

// ── This-phone storage (opt-in; private mode or blocked storage fails quietly) ──
export const store = {
  get(key) { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : null; } catch { return null; } },
  set(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch { return false; } },
  del(key) { try { localStorage.removeItem(key); } catch { /* ignore */ } },
};
