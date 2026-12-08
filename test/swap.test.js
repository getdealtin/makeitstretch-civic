// Swap (owner decision, Dec 8 2026): each meal has up to 3 options of its own. Swap steps through them and
// then back to the plan's pick. No two meals offer the same option, and no option is a near copy (same foods
// or same name) of a menu meal or another option. Old plan links ("w-d-slot") still open as the 1st option.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planMeals, rebuildList, parseSwap, swapCode, SWAP_OPTIONS, resolvePrices, indexRecipes } from '../engine/index.js';
import { packPlan, planHash, readHash } from '../public/keep.js';

const seed = indexRecipes(JSON.parse(readFileSync(new URL('../data/seed-recipes.json', import.meta.url), 'utf8')));
const nih = JSON.parse(readFileSync(new URL('../data/nih-recipes.json', import.meta.url), 'utf8')).recipes;
const all = [...seed, ...nih];
const run = (c, region = 'south') => planMeals({ leftover: 'sometimes', cuisine: [], avoid: [], have: [], ...c }, resolvePrices(region), all);

// This week's real answers (Dec 6–8 2026) that met the one-shared-backup problem, plus a tight budget.
const CASES = [
  [{ budget: 60, days: 7, people: 5, have: ['rice', 'bread', 'oil', 'eggs'], avoid: ['low_sodium', 'diabetic'], cuisine: ['american', 'southern', 'mediterranean'] }, 'south'],
  [{ budget: 100, days: 4, people: 3, have: ['rice', 'pasta'] }, 'south'],
  [{ budget: 50, days: 7, people: 1, have: ['rice', 'beans', 'oats', 'pasta', 'bread', 'potatoes', 'eggs', 'oil'], avoid: ['meat', 'pork'] }, 'midwest'],
  [{ budget: 95, days: 14, people: 2 }, 'northeast'],
  [{ budget: 25, days: 7, people: 2 }, 'south'],
];

test('each meal gets up to 3 options of its own, never shared and never a near copy', () => {
  for (const [c, region] of CASES) {
    const r = run(c, region);
    if (!r.state) continue;
    const menu = new Map(r.state.assigned.map(x => [x.rec.id, x.rec]));
    const menuIds = new Set([...menu.values()].map(m => m.id));
    const seen = new Map();
    let full = 0;
    for (const [key, alts] of Object.entries(r.state.altsFor)) {
      assert.ok(alts.length >= 1 && alts.length <= SWAP_OPTIONS, key);
      if (alts.length === SWAP_OPTIONS) full++;
      if (r.state.sharedAlts.includes(key)) { assert.equal(alts.length, 1); continue; } // tight budget: today's single shared backup
      for (const a of alts) {
        assert.ok(!menuIds.has(a.id), `${key}: ${a.recipe.title} is already on the menu`);
        assert.ok(!seen.has(a.id), `${key}: ${a.recipe.title} is also offered for ${seen.get(a.id)}`);
        seen.set(a.id, key);
      }
      const sigs = [...menu.values()].map(m => m.sig).concat(alts.map(a => a.sig));
      assert.equal(new Set(alts.map(a => a.sig)).size, alts.length, `${key}: two options use the same foods`);
      for (const a of alts) assert.equal(sigs.filter(s => s === a.sig).length, 1, `${key}: ${a.recipe.title} uses the same foods as a menu meal`);
      const titles = alts.map(a => a.recipe.title.trim().toLowerCase());
      assert.equal(new Set(titles).size, titles.length, `${key}: two options share a name`);
    }
    if (c.budget >= 50) assert.equal(r.state.sharedAlts.length, 0, `${JSON.stringify(c)}: no shared backups`);
    if (c.budget >= 50) assert.equal(full, Object.keys(r.state.altsFor).length, `${JSON.stringify(c)}: every meal has 3`);
  }
});

test('every option keeps the list complete and the plan within budget; old links still open', () => {
  for (const [c, region] of CASES) {
    const r = run(c, region);
    if (!r.state) continue;
    for (let n = 1; n <= SWAP_OPTIONS; n++) {
      const codes = r.state.assigned.filter(x => r.state.altsFor[`${x.slot}:${x.rec.id}`]?.[n - 1]).map(x => swapCode(x.key, n));
      const picked = new Map(codes.map(parseSwap));
      const recs = r.state.assigned.map(x => (picked.has(x.key) ? r.state.altsFor[`${x.slot}:${x.rec.id}`][n - 1] : x.rec));
      const out = rebuildList(r.state, codes);
      const on = new Set([...out.cart.map(i => i.id), ...out.have]);
      const gaps = [...new Set(recs.flatMap(rec => rec.uses.map(u => u.id).filter(id => !on.has(id)).map(id => `${rec.recipe.title}: ${id}`)))];
      assert.deepEqual(gaps, [], `${JSON.stringify(c)} option ${n}`);
      assert.ok(out.spent <= c.budget + 1e-9 || out.overBudget === +(out.spent - c.budget).toFixed(2), `${JSON.stringify(c)} option ${n}: ${out.spent}`);
    }
  }
  assert.deepEqual(parseSwap('0-1-dinner'), ['0-1-dinner', 1]);
  assert.deepEqual(parseSwap('1-6-lunch:3'), ['1-6-lunch', 3]);
  assert.equal(parseSwap('0-1-dinner:x'), null);
  assert.equal(swapCode('0-1-dinner', 1), '0-1-dinner');
  const answers = { budget: 60, days: 7, people: 2, zip: null, leftover: 'sometimes', store: 'full', cuisine: [], avoid: [], have: [], list: 'full' };
  const back = readHash(planHash(packPlan(answers, { swaps: ['0-1-dinner', '0-2-lunch:3', '0-3-lunch:x'], checked: [] })));
  assert.deepEqual(back.state.swaps, ['0-1-dinner', '0-2-lunch:3'], 'old codes kept, new codes kept, junk dropped');
});
