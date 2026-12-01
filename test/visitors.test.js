// Unique visitors (owner request, Nov 28 2026): each browser keeps only the date of its last visit; a page
// load reports new / returning / repeat, and admin counts unique visitors per Central day and per month.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { visitKind, localDay } from '../public/keep.js';
import { cleanEvent, uniqueVisitors, centralDay } from '../server/events.js';

const at = s => new Date(s); // local time in the test runner

test('a browser is new once a month, returning once a day after that, and a repeat otherwise', () => {
  let note = null;
  const step = when => { const r = visitKind(note, at(when)); note = r.next; return r.kind; };
  assert.equal(step('2026-11-03T09:00:00'), 'new');        // first visit ever
  assert.equal(step('2026-11-03T09:05:00'), 'repeat');     // reload
  assert.equal(step('2026-11-03T21:00:00'), 'repeat');     // back the same evening
  assert.equal(step('2026-11-10T08:00:00'), 'returning');  // a week later, same month
  assert.equal(step('2026-12-01T08:00:00'), 'new');        // a new month
  assert.deepEqual(note, { d: '2026-12-01' });             // the only thing kept: a date
  assert.equal(localDay(at('2026-02-05T23:59:00')), '2026-02-05');
});

test('a missing or garbled note counts as new, never as an error', () => {
  for (const seen of [null, undefined, {}, { d: 42 }, { d: 'yesterday' }, 'x'])
    assert.equal(visitKind(seen, at('2026-11-28T10:00:00')).kind, 'new');
});

test('only the four kinds are recorded with a page view', () => {
  for (const uv of ['new', 'returning', 'repeat', 'unknown'])
    assert.equal(cleanEvent({ event: 'page_view', session_id: 'abc123def456', data: { uv } }).data.uv, uv);
  assert.equal(cleanEvent({ event: 'page_view', session_id: 'abc123def456', data: { uv: 'me@x.com' } }).data.uv, undefined);
});

test('admin counts: unique visitors per Central day and month; page loads kept separately', () => {
  const now = Date.parse('2026-11-28T20:00:00Z'); // 2 pm in Austin
  const v = (iso, uv) => ({ event: 'page_view', created_at: iso, data: uv ? { uv } : {} });
  const views = [
    v('2026-11-27T15:00:00Z'),                // before counting began: a page load only
    v('2026-11-28T15:00:00Z', 'new'),
    v('2026-11-28T15:01:00Z', 'repeat'),
    v('2026-11-28T16:00:00Z', 'returning'),
    v('2026-11-28T17:00:00Z', 'new'),
    v('2026-11-28T17:30:00Z', 'unknown'),
    v('2026-11-29T05:30:00Z', 'new'),        // 11:30 pm Nov 28 in Austin: still "today"
  ];
  const u = uniqueVisitors(views, views, now);
  assert.equal(u.since, '2026-11-28');
  assert.equal(u.page_loads, 7);
  assert.deepEqual(u.today, { day: '2026-11-28', loads: 6, unique: 4, new: 3, returning: 1 });
  assert.deepEqual(u.month, { month: '2026-11', unique: 3 });
  assert.equal(u.unknown, 1);
  assert.deepEqual(u.per_day[0], ['2026-11-28', 6, 4, 3]);
  assert.deepEqual(u.per_day[1], ['2026-11-27', 1, 0, 0]);
  assert.equal(centralDay('2026-12-01T05:59:00Z'), '2026-11-30');
});

test('unique visitors this month include page views from before the admin date range', () => {
  const now = Date.parse('2026-11-28T20:00:00Z');
  const early = { event: 'page_view', created_at: '2026-11-02T15:00:00Z', data: { uv: 'new' } };
  const recent = { event: 'page_view', created_at: '2026-11-27T15:00:00Z', data: { uv: 'new' } };
  const lastMonth = { event: 'page_view', created_at: '2026-10-30T15:00:00Z', data: { uv: 'new' } };
  assert.equal(uniqueVisitors([recent], [lastMonth, early, recent], now).month.unique, 2);
});

test('automated loads are never visitors; loads without a version tag show as old code (Nov 30 2026)', () => {
  const now = Date.parse('2026-11-30T20:00:00Z');
  const v = (iso, data) => ({ event: 'page_view', created_at: iso, data });
  const views = [
    v('2026-11-30T14:00:00Z', { uv: 'new' }),                         // before versions were sent: not "old"
    v('2026-11-30T15:00:00Z', { uv: 'new', v: 'abc1234' }),
    v('2026-11-30T15:05:00Z', { uv: 'new', v: 'abc1234', bot: true }), // a program
    v('2026-11-30T16:00:00Z', {}),                                     // old saved copy
    v('2026-11-30T17:00:00Z', { uv: 'returning', v: 'abc1234' }),
  ];
  const u = uniqueVisitors(views, views, now);
  assert.equal(u.page_loads, 5);
  assert.equal(u.automated, 1);
  assert.equal(u.old_code, 1);
  assert.equal(u.today.unique, 3);
  assert.equal(u.month.unique, 2);
  assert.equal(cleanEvent({ event: 'page_view', session_id: 'abc123def456', data: { v: 'ABC 123<', bot: 'yes' } }).data.v, undefined);
  assert.equal(cleanEvent({ event: 'page_view', session_id: 'abc123def456', data: { v: '9f3c2a1', bot: true } }).data.bot, true);
});
