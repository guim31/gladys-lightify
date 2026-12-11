import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, groupWanted, normalizeConfig, parseGroupFilter } from '../src/config.js';

test('defaults, and what the form may send', () => {
  assert.deepEqual(normalizeConfig({}), {
    host: '',
    invalidHost: false,
    port: 4000,
    intervalSeconds: 10,
    importGroups: true,
    groupFilter: null,
    transition: 0.5,
    language: 'fr',
  });
  const config = normalizeConfig({
    host: ' 192.0.2.20 ',
    interval: '60',
    import_groups: 'false',
    transition: 2,
    language: 'de',
  });
  assert.deepEqual(
    [config.host, config.intervalSeconds, config.importGroups, config.transition, config.language],
    ['192.0.2.20', 60, false, 2, 'de'],
  );
  assert.equal(normalizeConfig({ host: 'http://192.0.2.20/' }).invalidHost, true);
  assert.equal(normalizeConfig({ interval: '1' }).intervalSeconds, 10);
  assert.equal(DEFAULT_CONFIG.language, 'fr');
});

test('the group filter: names without case, or numbers', () => {
  const filter = parseGroupFilter(' Kitchen ; 3,, ');
  assert.deepEqual(filter, ['kitchen', '3']);
  assert.equal(groupWanted(filter, { number: 2, name: 'KITCHEN' }), true);
  assert.equal(groupWanted(filter, { number: 3, name: 'Living' }), true);
  assert.equal(groupWanted(filter, { number: 1, name: 'Hall' }), false);
  assert.equal(groupWanted(parseGroupFilter(''), { number: 1, name: 'Hall' }), true);
});
