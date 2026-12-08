// "Pet food & care" (owner decision, Dec 7 2026): a sixth "Need help with anything else?" chip on every
// site, showing Pet Help Finder only. 2-1-1 is left off this chip (211.org says nothing about pets).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CITIES } from '../cities/index.js';
import { cleanEvent } from '../server/events.js';
import { rolesOf, NO_211_NEEDS } from '../server/report.js';
import en from '../public/i18n/en.js';
import es from '../public/i18n/es.js';
import vi from '../public/i18n/vi.js';
import zh from '../public/i18n/zh-Hans.js';

test('every site offers the pet chip, with Pet Help Finder in every language it offers', () => {
  for (const id of ['national', 'austin']) {
    const city = CITIES[id];
    assert.ok(city.needs.includes('pets'), id);
    const pets = city.resources.filter(r => (r.needs || []).includes('pets'));
    assert.deepEqual(pets.map(r => r.id), ['pet-help-finder'], id);
    assert.equal(pets[0].url, 'https://www.pethelpfinder.org/');
    for (const lang of city.languages.filter(l => l !== 'en'))
      assert.ok(city.i18n[lang].resources['pet-help-finder'].description, `${id} ${lang}`);
  }
  for (const t of [en, es, vi, zh]) assert.ok(t.need_pets);
  assert.equal(en.need_pets, 'Pet food & care');
});

test('a pet tap is recorded; 2-1-1 does not count as a source opened for pets', () => {
  assert.equal(cleanEvent({ event: 'need_tapped', session_id: 'abc123def456', data: { need: 'pets' } }).data.need, 'pets');
  assert.deepEqual(NO_211_NEEDS, ['pets']);
  const roles = rolesOf(CITIES.national.resources);
  assert.deepEqual(roles.needs.pets, ['pet-help-finder']);
  assert.ok(roles.any_need.length, '2-1-1 still counts for the other needs');
});
